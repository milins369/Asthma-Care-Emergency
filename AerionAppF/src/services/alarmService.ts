import notifee, {
  AlarmType,
  AndroidCategory,
  AndroidImportance,
  AndroidNotificationSetting,
  AndroidVisibility,
  AuthorizationStatus,
  EventType,
  RepeatFrequency,
  type TimestampTrigger,
  TriggerType,
} from '@notifee/react-native';
import {
  DeviceEventEmitter,
  NativeModules,
  Platform,
  TurboModuleRegistry,
} from 'react-native';
import {COLORS} from '../theme/theme';
import type {
  MedicationItem,
  MedicationRepeatMode,
} from '../types/models';
import {computeSnoozedTime24} from '../utils/validation';

export const ALARM_CHANNEL_ID = 'aerion-medication-alarm-v1';

export interface NativePendingAlarmAction {
  action: 'snooze' | 'delete';
  id: string;
  time?: string;
  updatedAt?: number;
}

interface NativeAerionAlarmSpec {
  syncAlarms(medications: MedicationItem[]): Promise<boolean>;
  scheduleAlarm(medication: MedicationItem): Promise<string | null>;
  cancelAlarm(medicationId: string): Promise<boolean>;
  cancelAllAlarms(): Promise<boolean>;
  stopRingingAlarm(): Promise<boolean>;
  canScheduleExactAlarms(): Promise<boolean>;
  areNotificationsEnabled?: () => Promise<boolean>;
  openPermissionSettings?: (target: 'alarm' | 'notification') => Promise<boolean>;
  consumePendingActions?: () => Promise<string>;
  consumeAdherenceEvents?: () => Promise<string>;
}

export interface NativeAdherenceEvent {
  medicationId: string;
  medicationName: string;
  dosageType: string;
  scheduledTime: string;
  action: 'taken' | 'missed' | 'snoozed';
  onTime: boolean;
  delayMinutes: number;
  completedAtMs: number;
  source?: string;
}

function getNativeAlarmModule(): NativeAerionAlarmSpec | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return null;
  }
  try {
    const turboProxy = (globalThis as {__turboModuleProxy?: unknown})
      .__turboModuleProxy;
    const mod =
      turboProxy != null
        ? (TurboModuleRegistry.get('AerionAlarm') ?? NativeModules?.AerionAlarm)
        : NativeModules?.AerionAlarm;
    if (mod && typeof mod.syncAlarms === 'function') {
      return mod as NativeAerionAlarmSpec;
    }
    return null;
  } catch {
    return null;
  }
}

export function getAlarmNotificationId(medicationId: string): string {
  return `aerion_med_alarm_${medicationId}`;
}

/**
 * Computes the next upcoming timestamp in milliseconds for a schedule ("once" | "daily" | "weekly").
 */
export function computeNextAlarmTimestamp(
  hhmm: string,
  now: Date = new Date(),
  repeatMode: MedicationRepeatMode = 'daily',
  repeatDays: number[] = [],
): number {
  const [hStr, mStr] = hhmm.split(':');
  const hours = Number(hStr);
  const minutes = Number(mStr);
  const safeH = Number.isNaN(hours) ? 8 : hours;
  const safeM = Number.isNaN(minutes) ? 0 : minutes;

  if (repeatMode === 'weekly' && repeatDays.length > 0) {
    const validDays = new Set(repeatDays.filter(d => d >= 0 && d <= 6));
    if (validDays.size > 0) {
      for (let offset = 0; offset <= 7; offset += 1) {
        const candidate = new Date(now.getTime());
        candidate.setDate(candidate.getDate() + offset);
        candidate.setHours(safeH, safeM, 0, 0);
        if (
          validDays.has(candidate.getDay()) &&
          candidate.getTime() > now.getTime()
        ) {
          return candidate.getTime();
        }
      }
    }
  }

  const target = new Date(now.getTime());
  target.setHours(safeH, safeM, 0, 0);

  if (target.getTime() <= now.getTime()) {
    target.setDate(target.getDate() + 1);
  }
  return target.getTime();
}

export function applyPendingActionsToMedications(
  current: MedicationItem[],
  actions: NativePendingAlarmAction[],
): {nextList: MedicationItem[]; changed: boolean} {
  if (!actions || actions.length === 0) {
    return {nextList: current, changed: false};
  }
  let next = [...current];
  let changed = false;

  for (const act of actions) {
    if (!act?.id) {
      continue;
    }
    if (act.action === 'delete') {
      const before = next.length;
      next = next.filter(m => m.id !== act.id);
      if (next.length !== before) {
        changed = true;
      }
    } else if (act.action === 'snooze' && act.time) {
      let found = false;
      next = next.map(m => {
        if (m.id === act.id) {
          found = true;
          if (m.time !== act.time || !m.isEnabled) {
            changed = true;
            return {...m, time: act.time!, isEnabled: true};
          }
        }
        return m;
      });
      if (!found) {
        changed = false;
      }
    }
  }

  return {nextList: next, changed};
}

export async function consumePendingNativeAlarmActions(): Promise<
  NativePendingAlarmAction[]
> {
  const nativeAlarm = getNativeAlarmModule();
  if (!nativeAlarm || typeof nativeAlarm.consumePendingActions !== 'function') {
    return [];
  }
  try {
    const raw = await nativeAlarm.consumePendingActions();
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed)
      ? (parsed as NativePendingAlarmAction[])
      : [];
  } catch {
    return [];
  }
}

export async function consumeNativeAdherenceEvents(): Promise<
  NativeAdherenceEvent[]
> {
  const nativeAlarm = getNativeAlarmModule();
  if (!nativeAlarm || typeof nativeAlarm.consumeAdherenceEvents !== 'function') {
    return [];
  }
  try {
    const raw = await nativeAlarm.consumeAdherenceEvents();
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    return Array.isArray(parsed) ? (parsed as NativeAdherenceEvent[]) : [];
  } catch {
    return [];
  }
}

export function subscribeToNativeAlarmChanges(
  listener: () => void,
): () => void {
  if (Platform.OS !== 'android') {
    return () => {};
  }
  const sub = DeviceEventEmitter.addListener('AerionAlarmStateChanged', () => {
    listener();
  });
  return () => {
    sub.remove();
  };
}

export async function ensureAlarmChannel(): Promise<string> {
  if (Platform.OS !== 'android') {
    return ALARM_CHANNEL_ID;
  }

  return notifee.createChannel({
    id: ALARM_CHANNEL_ID,
    name: 'Inhaler & Medication Alarms',
    description: 'High-priority medical reminder alerts.',
    importance: AndroidImportance.HIGH,
    sound: 'default',
    bypassDnd: true,
    vibration: true,
    vibrationPattern: [300, 600, 300, 600],
    visibility: AndroidVisibility.PUBLIC,
    lights: true,
    lightColor: COLORS.primaryAccent,
  });
}

export interface AlarmPermissionStatus {
  notificationsGranted: boolean;
  exactAlarmEnabled: boolean;
  criticalAlertsGranted: boolean;
}

/**
 * Checks notification & exact-alarm permissions non-destructively without launching OS prompts.
 * Uses Android's native NotificationManagerCompat & AlarmManager directly for instant accuracy.
 */
export async function checkAlarmPermissions(): Promise<AlarmPermissionStatus> {
  const nativeAlarm = getNativeAlarmModule();
  let notificationsGranted = true;
  let exactAlarmEnabled = true;
  let criticalAlertsGranted = true;

  if (Platform.OS === 'android' && nativeAlarm) {
    try {
      if (typeof nativeAlarm.areNotificationsEnabled === 'function') {
        notificationsGranted = await nativeAlarm.areNotificationsEnabled();
      }
      exactAlarmEnabled = await nativeAlarm.canScheduleExactAlarms();
      return {
        notificationsGranted,
        exactAlarmEnabled,
        criticalAlertsGranted,
      };
    } catch {
      // Fall through to Notifee status read below
    }
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    const settings = await Promise.race([
      notifee.getNotificationSettings(),
      new Promise<null>(resolve => {
        timeoutId = setTimeout(() => resolve(null), 1500);
      }),
    ]);
    if (settings) {
      notificationsGranted =
        settings.authorizationStatus === AuthorizationStatus.AUTHORIZED ||
        settings.authorizationStatus === AuthorizationStatus.PROVISIONAL;
      if (Platform.OS === 'android') {
        exactAlarmEnabled =
          settings.android?.alarm !== AndroidNotificationSetting.DISABLED;
      } else {
        criticalAlertsGranted = settings.ios?.criticalAlert === 1;
      }
    }
  } catch {
    // Keep permissive default only on fallback failure
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  return {
    notificationsGranted,
    exactAlarmEnabled,
    criticalAlertsGranted,
  };
}

export async function requestAlarmPermissions(): Promise<AlarmPermissionStatus> {
  const current = await checkAlarmPermissions();
  if (current.notificationsGranted && current.exactAlarmEnabled) {
    return current;
  }

  let timeoutId: ReturnType<typeof setTimeout> | null = null;
  try {
    await Promise.race([
      notifee.requestPermission({
        alert: true,
        sound: true,
        badge: true,
        criticalAlert: true,
      }),
      new Promise<null>(resolve => {
        timeoutId = setTimeout(() => resolve(null), 2500);
      }),
    ]);
  } catch {
    // Ignore and re-read actual OS state below
  } finally {
    if (timeoutId) {
      clearTimeout(timeoutId);
    }
  }

  return checkAlarmPermissions();
}

export async function openExactAlarmSettings(
  target: 'alarm' | 'notification' = 'alarm',
): Promise<void> {
  if (Platform.OS !== 'android') {
    return;
  }
  const nativeAlarm = getNativeAlarmModule();
  if (nativeAlarm && typeof nativeAlarm.openPermissionSettings === 'function') {
    await nativeAlarm.openPermissionSettings(target);
    return;
  }
  await notifee.openAlarmPermissionSettings();
}

async function cancelNotifeeMedicationTriggers(): Promise<void> {
  try {
    const existingIds = await notifee.getTriggerNotificationIds();
    for (const id of existingIds) {
      if (id.startsWith('aerion_med_alarm_')) {
        await notifee.cancelTriggerNotification(id);
        await notifee.cancelDisplayedNotification(id);
      }
    }
  } catch {
    // Ignore when notifee has no scheduled triggers
  }
}

export async function scheduleMedicationAlarm(
  medication: MedicationItem,
): Promise<string | null> {
  const nativeAlarm = getNativeAlarmModule();
  if (nativeAlarm) {
    return nativeAlarm.scheduleAlarm(medication);
  }

  const notificationId = getAlarmNotificationId(medication.id);

  if (!medication.isEnabled) {
    await cancelMedicationAlarm(medication.id);
    return null;
  }

  await ensureAlarmChannel();

  const repeatMode: MedicationRepeatMode = medication.repeatMode ?? 'daily';
  const isNotificationMode = false;
  const timestamp = computeNextAlarmTimestamp(
    medication.time,
    new Date(),
    repeatMode,
    medication.repeatDays ?? [],
  );

  const repeatFrequency =
    repeatMode === 'once'
      ? undefined
      : repeatMode === 'weekly'
        ? RepeatFrequency.WEEKLY
        : RepeatFrequency.DAILY;

  const trigger: TimestampTrigger = {
    type: TriggerType.TIMESTAMP,
    timestamp,
    ...(repeatFrequency !== undefined ? {repeatFrequency} : {}),
    alarmManager: {
      type: AlarmType.SET_ALARM_CLOCK,
    },
  };

  await notifee.createTriggerNotification(
    {
      id: notificationId,
      title: 'Aerion • Medication Time',
      body: `${medication.name} — Take your scheduled dose now.`,
      data: {
        medicationId: medication.id,
        medicationName: medication.name,
        dosageType: medication.dosageType,
        reminderType: medication.reminderType ?? 'alarm',
        repeatMode,
      },
      android: {
        channelId: ALARM_CHANNEL_ID,
        color: COLORS.primaryAccent,
        category: isNotificationMode
          ? AndroidCategory.REMINDER
          : AndroidCategory.ALARM,
        importance: AndroidImportance.HIGH,
        visibility: AndroidVisibility.PUBLIC,
        loopSound: !isNotificationMode,
        lightUpScreen: !isNotificationMode,
        ongoing: !isNotificationMode,
        autoCancel: isNotificationMode,
        vibrationPattern: [300, 600, 300, 600],
        pressAction: {
          id: 'default',
          launchActivity: 'default',
        },
        ...(!isNotificationMode
          ? {
              fullScreenAction: {
                id: 'default',
                launchActivity: 'default',
              },
            }
          : {}),
        actions: [
          {
            title: 'Mark Taken',
            pressAction: {id: 'mark-taken'},
          },
          {
            title: 'Snooze 5 min',
            pressAction: {id: 'snooze-5'},
          },
        ],
      },
      ios: {
        sound: 'default',
        critical: !isNotificationMode,
        criticalVolume: 1.0,
        interruptionLevel: isNotificationMode ? 'timeSensitive' : 'critical',
      },
    },
    trigger,
  );

  return notificationId;
}

export async function cancelMedicationAlarm(
  medicationId: string,
): Promise<void> {
  const nativeAlarm = getNativeAlarmModule();
  if (nativeAlarm) {
    await nativeAlarm.cancelAlarm(medicationId);
  }
  const notificationId = getAlarmNotificationId(medicationId);
  await notifee.cancelTriggerNotification(notificationId);
  await notifee.cancelDisplayedNotification(notificationId);
}

export async function cancelAllMedicationAlarms(): Promise<void> {
  const nativeAlarm = getNativeAlarmModule();
  if (nativeAlarm) {
    await nativeAlarm.cancelAllAlarms();
  }
  await cancelNotifeeMedicationTriggers();
}

export async function syncMedicationAlarms(
  medications: MedicationItem[],
): Promise<void> {
  const nativeAlarm = getNativeAlarmModule();
  if (nativeAlarm) {
    cancelNotifeeMedicationTriggers().catch(() => {});
    await nativeAlarm.syncAlarms(medications);
    return;
  }

  const existingIds = await notifee.getTriggerNotificationIds();
  const activeIds = new Set(
    medications.filter(m => m.isEnabled).map(m => getAlarmNotificationId(m.id)),
  );

  for (const id of existingIds) {
    if (id.startsWith('aerion_med_alarm_') && !activeIds.has(id)) {
      await notifee.cancelTriggerNotification(id);
    }
  }

  for (const med of medications) {
    if (med.isEnabled) {
      await scheduleMedicationAlarm(med);
    } else {
      await cancelMedicationAlarm(med.id);
    }
  }
}

export type NotifeeActionCallback = (
  action: NativePendingAlarmAction,
) => void | Promise<void>;

let fallbackActionListener: NotifeeActionCallback | null = null;

export function setFallbackAlarmActionHandler(
  handler: NotifeeActionCallback | null,
): void {
  fallbackActionListener = handler;
}

export async function handleAlarmNotificationEvent(
  type: EventType,
  detail: {
    notification?: {
      id?: string;
      title?: string;
      body?: string;
      data?: Record<string, string | object | number>;
    };
    pressAction?: {id: string};
  },
): Promise<void> {
  if (type !== EventType.ACTION_PRESS) {
    return;
  }

  const notificationId = detail.notification?.id;
  const actionId = detail.pressAction?.id;
  if (!notificationId || !actionId) {
    return;
  }

  const rawMedId = detail.notification?.data?.medicationId;
  const medicationId =
    typeof rawMedId === 'string' && rawMedId.trim()
      ? rawMedId.trim()
      : notificationId.replace(/^aerion_med_alarm_/, '');
  const repeatMode = detail.notification?.data?.repeatMode;

  if (actionId === 'mark-taken') {
    await notifee.cancelDisplayedNotification(notificationId);
    if (repeatMode === 'once') {
      await notifee.cancelTriggerNotification(notificationId).catch(() => {});
      await fallbackActionListener?.({action: 'delete', id: medicationId});
    }
    return;
  }

  if (actionId === 'snooze-5') {
    await notifee.cancelDisplayedNotification(notificationId);
    await ensureAlarmChannel();
    const snoozedTime = computeSnoozedTime24(5);
    const isNotificationMode = false;

    const snoozeTrigger: TimestampTrigger = {
      type: TriggerType.TIMESTAMP,
      timestamp: Date.now() + 5 * 60 * 1000,
      alarmManager: {
        type: AlarmType.SET_ALARM_CLOCK,
      },
    };
    await notifee.createTriggerNotification(
      {
        id: `${notificationId}_snooze`,
        title: detail.notification?.title ?? 'Aerion • Medication Time',
        body:
          detail.notification?.body ??
          'Medication — Take your scheduled dose now.',
        data: detail.notification?.data,
        android: {
          channelId: ALARM_CHANNEL_ID,
          color: COLORS.primaryAccent,
          category: isNotificationMode
            ? AndroidCategory.REMINDER
            : AndroidCategory.ALARM,
          importance: AndroidImportance.HIGH,
          visibility: AndroidVisibility.PUBLIC,
          loopSound: !isNotificationMode,
          lightUpScreen: !isNotificationMode,
          ongoing: !isNotificationMode,
          autoCancel: isNotificationMode,
          ...(!isNotificationMode
            ? {
                fullScreenAction: {id: 'default', launchActivity: 'default'},
              }
            : {}),
          pressAction: {id: 'default', launchActivity: 'default'},
        },
        ios: {
          sound: 'default',
          critical: !isNotificationMode,
          criticalVolume: 1.0,
          interruptionLevel: isNotificationMode ? 'timeSensitive' : 'critical',
        },
      },
      snoozeTrigger,
    );

    await fallbackActionListener?.({
      action: 'snooze',
      id: medicationId,
      time: snoozedTime,
    });
  }
}

export function registerAlarmForegroundHandler(): () => void {
  return notifee.onForegroundEvent(({type, detail}) => {
    handleAlarmNotificationEvent(type, detail).catch(() => {});
  });
}

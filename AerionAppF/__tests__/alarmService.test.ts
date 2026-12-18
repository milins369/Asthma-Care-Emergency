import notifee, {
  AlarmType,
  AndroidCategory,
  EventType,
  RepeatFrequency,
} from '@notifee/react-native';
import {
  applyPendingActionsToMedications,
  cancelMedicationAlarm,
  computeNextAlarmTimestamp,
  handleAlarmNotificationEvent,
  scheduleMedicationAlarm,
  setFallbackAlarmActionHandler,
} from '../src/services/alarmService';
import {
  computeSnoozedTime24,
  formatRepeatScheduleLabel,
} from '../src/utils/validation';

describe('Medication & Inhaler Alarm service', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    setFallbackAlarmActionHandler(null);
  });

  test('computes next daily and weekly occurrence accurately in the future', () => {
    // 2026-06-10 is a Wednesday (day = 3)
    const wedMorning = new Date(2026, 5, 10, 9, 0, 0, 0);
    const laterSameDay = computeNextAlarmTimestamp('14:30', wedMorning, 'daily');
    expect(new Date(laterSameDay).getDate()).toBe(10);

    const earlierToday = computeNextAlarmTimestamp('07:30', wedMorning, 'daily');
    expect(new Date(earlierToday).getDate()).toBe(11);

    // Weekly on Friday (day = 5) & Monday (day = 1) -> next match from Wed is Fri Jun 12
    const nextFriday = computeNextAlarmTimestamp(
      '08:00',
      wedMorning,
      'weekly',
      [1, 5],
    );
    expect(new Date(nextFriday).getDay()).toBe(5);
    expect(new Date(nextFriday).getDate()).toBe(12);
  });

  test('schedules branded Aerion alarm vs notification reminder with repeat options', async () => {
    const id = await scheduleMedicationAlarm({
      id: 'med_1',
      name: 'Rescue Inhaler',
      dosageType: 'Rescue Inhaler',
      time: '08:00',
      isEnabled: true,
      reminderType: 'alarm',
      repeatMode: 'daily',
    });

    expect(id).toBe('aerion_med_alarm_med_1');
    expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'aerion_med_alarm_med_1',
        title: 'Aerion • Medication Time',
        body: 'Rescue Inhaler — Take your scheduled dose now.',
        android: expect.objectContaining({
          category: AndroidCategory.ALARM,
          loopSound: true,
          fullScreenAction: expect.any(Object),
        }),
        ios: expect.objectContaining({
          critical: true,
          criticalVolume: 1.0,
          interruptionLevel: 'critical',
        }),
      }),
      expect.objectContaining({
        repeatFrequency: RepeatFrequency.DAILY,
        alarmManager: {type: AlarmType.SET_ALARM_CLOCK},
      }),
    );

    jest.clearAllMocks();
    await scheduleMedicationAlarm({
      id: 'med_notif_once',
      name: 'Budesonide',
      dosageType: 'Controller Inhaler',
      time: '21:15',
      isEnabled: true,
      reminderType: 'notification',
      repeatMode: 'once',
    });

    expect(notifee.createTriggerNotification).toHaveBeenCalledWith(
      expect.objectContaining({
        id: 'aerion_med_alarm_med_notif_once',
        title: 'Aerion • Medication Time',
        body: 'Budesonide — Take your scheduled dose now.',
        android: expect.objectContaining({
          category: AndroidCategory.REMINDER,
          loopSound: false,
        }),
      }),
      expect.not.objectContaining({
        repeatFrequency: expect.anything(),
      }),
    );
  });

  test('cancels alarm when medication is disabled', async () => {
    const res = await scheduleMedicationAlarm({
      id: 'med_2',
      name: 'Controller',
      dosageType: 'Controller Inhaler',
      time: '20:00',
      isEnabled: false,
    });
    expect(res).toBeNull();
    expect(notifee.cancelTriggerNotification).toHaveBeenCalledWith(
      'aerion_med_alarm_med_2',
    );
  });

  test('applies snooze +5 min and auto-deletes only single (once) items on Mark Taken', async () => {
    const baseList = [
      {
        id: 'med_once',
        name: 'Single Dose',
        dosageType: 'Oral Tablet',
        time: '08:00',
        isEnabled: true,
        reminderType: 'alarm' as const,
        repeatMode: 'once' as const,
      },
      {
        id: 'med_daily',
        name: 'Daily Controller',
        dosageType: 'Controller Inhaler',
        time: '09:00',
        isEnabled: true,
        reminderType: 'notification' as const,
        repeatMode: 'daily' as const,
      },
    ];

    const snoozed = applyPendingActionsToMedications(baseList, [
      {action: 'snooze', id: 'med_daily', time: '09:05'},
    ]);
    expect(snoozed.changed).toBe(true);
    expect(snoozed.nextList.find(m => m.id === 'med_daily')?.time).toBe(
      '09:05',
    );

    const deletedSingle = applyPendingActionsToMedications(snoozed.nextList, [
      {action: 'delete', id: 'med_once'},
    ]);
    expect(deletedSingle.changed).toBe(true);
    expect(deletedSingle.nextList).toHaveLength(1);
    expect(deletedSingle.nextList[0].id).toBe('med_daily');
  });

  test('handles snooze-5 and mark-taken notification events properly', async () => {
    const events: Array<{action: string; id: string; time?: string}> = [];
    setFallbackAlarmActionHandler(act => {
      events.push(act);
    });

    await handleAlarmNotificationEvent(EventType.ACTION_PRESS, {
      notification: {
        id: 'aerion_med_alarm_med_1',
        title: 'Aerion • Medication Time',
        data: {medicationId: 'med_1', repeatMode: 'daily'},
      },
      pressAction: {id: 'snooze-5'},
    });
    expect(notifee.cancelDisplayedNotification).toHaveBeenCalledWith(
      'aerion_med_alarm_med_1',
    );
    expect(notifee.createTriggerNotification).toHaveBeenCalled();
    expect(events[0]).toEqual(
      expect.objectContaining({action: 'snooze', id: 'med_1'}),
    );

    // Daily Mark Taken keeps reminder active (no delete)
    await handleAlarmNotificationEvent(EventType.ACTION_PRESS, {
      notification: {
        id: 'aerion_med_alarm_med_1',
        data: {medicationId: 'med_1', repeatMode: 'daily'},
      },
      pressAction: {id: 'mark-taken'},
    });
    expect(events).toHaveLength(1);

    // Single (once) Mark Taken removes reminder automatically
    await handleAlarmNotificationEvent(EventType.ACTION_PRESS, {
      notification: {
        id: 'aerion_med_alarm_med_once',
        data: {medicationId: 'med_once', repeatMode: 'once'},
      },
      pressAction: {id: 'mark-taken'},
    });
    expect(events[1]).toEqual({action: 'delete', id: 'med_once'});

    await cancelMedicationAlarm('med_1');
    expect(notifee.cancelTriggerNotification).toHaveBeenCalledWith(
      'aerion_med_alarm_med_1',
    );
  });

  test('formats repeat labels and snoozed times cleanly', () => {
    expect(formatRepeatScheduleLabel('once')).toBe('Single');
    expect(formatRepeatScheduleLabel('daily')).toBe('Daily');
    expect(formatRepeatScheduleLabel('weekly', [5, 1, 3])).toBe(
      'Mon, Wed, Fri',
    );
    const sample = new Date(2026, 5, 10, 23, 57, 0, 0);
    expect(computeSnoozedTime24(5, sample)).toBe('00:02');
  });
});

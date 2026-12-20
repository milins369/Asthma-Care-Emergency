import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  THREE_DAY_WINDOW_MS,
  loadAdherenceLogs,
  logManualDoseTaken,
  pruneAdherenceToThreeDays,
  summarizeTodayAdherence,
  type AdherenceLogEntry,
} from '../src/services/adherenceService';

jest.mock('../src/services/aiService', () => ({
  recordMedicationAdherenceApi: jest.fn(async () => ({
    saved: true,
    eventbridge_called: false,
  })),
}));

jest.mock('../src/services/alarmService', () => ({
  consumeNativeAdherenceEvents: jest.fn(async () => []),
}));

describe('Medication alarm on-time completion & 3-day rolling memory', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('prunes entries older than 3 days (72h) while retaining 0, 1, and 2 day old completions', () => {
    const now = Date.parse('2026-12-20T12:00:00.000Z');
    const make = (id: string, ageHours: number): AdherenceLogEntry => ({
      id,
      medicationId: `med_${id}`,
      medicationName: 'Budesonide',
      dosageType: 'Controller Inhaler',
      scheduledTime: '08:00',
      scheduledDate: '2026-12-20',
      action: 'taken',
      onTime: true,
      delayMinutes: 0,
      completedAt: new Date(now - ageHours * 3600_000).toISOString(),
      source: 'alarm',
      syncedToBackend: false,
    });

    const entries = [
      make('today', 2),
      make('day1', 24),
      make('day2', 60),
      make('edge_inside', 71),
      make('expired_73h', 73),
      make('expired_5d', 120),
    ];

    const kept = pruneAdherenceToThreeDays(entries, now);
    expect(kept.map(e => e.id)).toEqual([
      'today',
      'day1',
      'day2',
      'edge_inside',
    ]);
    expect(THREE_DAY_WINDOW_MS).toBe(3 * 24 * 60 * 60 * 1000);
  });

  test('stopping/completing a medication alarm records onTime=true and persists across reloads', async () => {
    await logManualDoseTaken({
      patientId: '123456',
      medicationId: 'med_1',
      medicationName: 'Salbutamol Rescue Inhaler',
      dosageType: 'Rescue Inhaler',
      scheduledTime: '08:00',
    });
    await logManualDoseTaken({
      patientId: '123456',
      medicationId: 'med_2',
      medicationName: 'Budesonide Controller',
      dosageType: 'Controller Inhaler',
      scheduledTime: '20:00',
    });

    const reloaded = await loadAdherenceLogs();
    expect(reloaded).toHaveLength(2);
    expect(reloaded.every(r => r.action === 'taken' && r.onTime === true)).toBe(
      true,
    );

    const summary = summarizeTodayAdherence(reloaded);
    expect(summary.takenOnTime).toBe(2);
    expect(summary.takenLate).toBe(0);
    expect(summary.takenMedIdsToday.has('med_1')).toBe(true);
    expect(summary.takenMedIdsToday.has('med_2')).toBe(true);
  });

  test('automatically strips expired records (>3 days) on load from storage', async () => {
    const expiredEntry: AdherenceLogEntry = {
      id: 'old_1',
      medicationId: 'med_old',
      medicationName: 'Old Inhaler',
      dosageType: 'Rescue Inhaler',
      scheduledTime: '09:00',
      scheduledDate: '2026-12-10',
      action: 'taken',
      onTime: true,
      delayMinutes: 0,
      completedAt: new Date(Date.now() - 4 * 24 * 3600_000).toISOString(),
      source: 'alarm',
      syncedToBackend: true,
    };
    const recentEntry: AdherenceLogEntry = {
      ...expiredEntry,
      id: 'recent_1',
      medicationId: 'med_recent',
      medicationName: 'Active Inhaler',
      completedAt: new Date(Date.now() - 12 * 3600_000).toISOString(),
    };
    await AsyncStorage.setItem(
      '@aerion:adherence_3day_history_v1',
      JSON.stringify([expiredEntry, recentEntry]),
    );

    const loaded = await loadAdherenceLogs();
    expect(loaded).toHaveLength(1);
    expect(loaded[0].id).toBe('recent_1');
  });
});

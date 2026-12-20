import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  cacheLatestReportLocally,
  getLocalYmd,
  hasBreathworkToday,
  loadAqiHistory24h,
  loadCachedReportLocally,
  recordAqiHistoryEntry,
  recordBreathworkCompletion,
} from '../src/services/reportHistoryService';

describe('24-hour wellness report history helpers', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  test('hasBreathworkToday counts strictly 12am to next 12am local day', () => {
    const now = new Date(2026, 11, 20, 14, 30, 0);
    const yesterdayLate = new Date(2026, 11, 19, 23, 59, 0);
    const todayEarly = new Date(2026, 11, 20, 0, 5, 0);

    expect(
      hasBreathworkToday(
        [
          {
            completedAt: yesterdayLate.toISOString(),
            localDate: getLocalYmd(yesterdayLate),
            durationMinutes: 10,
            language: 'en',
            mode: 'slow',
          },
        ],
        now,
      ),
    ).toBe(false);

    expect(
      hasBreathworkToday(
        [
          {
            completedAt: todayEarly.toISOString(),
            localDate: getLocalYmd(todayEarly),
            durationMinutes: 10,
            language: 'hi',
            mode: 'moderate',
          },
        ],
        now,
      ),
    ).toBe(true);
  });

  test('recordBreathworkCompletion stores today session cleanly', async () => {
    const list = await recordBreathworkCompletion({
      durationMinutes: 10,
      language: 'en',
      mode: 'slow',
    });
    expect(list.length).toBe(1);
    expect(hasBreathworkToday(list)).toBe(true);
  });

  test('recordAqiHistoryEntry stores readings and deduplicates same reading within 15m', async () => {
    await recordAqiHistoryEntry({
      aqi: 82,
      category: 'Moderate',
      city: 'Ahmedabad',
      state: 'Gujarat',
    });
    await recordAqiHistoryEntry({
      aqi: 82,
      category: 'Moderate',
      city: 'Ahmedabad',
      state: 'Gujarat',
    });
    await recordAqiHistoryEntry({
      aqi: 112,
      category: 'Unhealthy for sensitive groups',
      city: 'Ahmedabad',
      state: 'Gujarat',
    });
    const hist = await loadAqiHistory24h();
    expect(hist.length).toBe(2);
    expect(hist[0].aqi).toBe(112);
    expect(hist[1].aqi).toBe(82);
  });

  test('cacheLatestReportLocally round-trips saved report for cooldown display', async () => {
    const sample = {
      has_report: true,
      patient_id: '623632',
      cooldown_active: true,
      remaining_seconds: 86400,
    };
    await cacheLatestReportLocally('623632', sample);
    const loaded = await loadCachedReportLocally<typeof sample>('623632');
    expect(loaded).toEqual(sample);
  });
});

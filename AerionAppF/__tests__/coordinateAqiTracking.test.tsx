import React from 'react';
import {act, create, type ReactTestRenderer} from 'react-test-renderer';
import {AppProvider, useApp} from '../src/context/AppContext';
import {AQI_REFRESH_INTERVAL_MS} from '../src/services/aqiService';
import {FOREGROUND_LOCATION_CHECK_INTERVAL_MS} from '../src/services/locationService';
import {getAqiAdvisory} from '../src/utils/aqi';
import {
  areCoordinatesAlmostSame,
  COORDINATE_MATCH_THRESHOLD_METERS,
} from '../src/utils/locationMatch';

jest.mock('../src/services/firebase', () => ({
  FIREBASE_CONFIGURED: false,
  completePatientOnboarding: jest.fn(),
  getActiveSession: jest.fn().mockResolvedValue(null),
  getPatientProfile: jest.fn().mockResolvedValue(null),
  logoutSession: jest.fn().mockResolvedValue(undefined),
  saveActiveSession: jest.fn().mockResolvedValue(undefined),
  saveCaretakers: jest.fn(),
  saveMedications: jest.fn(),
  subscribeToPatientProfile: jest.fn(() => () => {}),
  updateCaretakerOwnName: jest.fn(),
  updatePatientProfile: jest.fn(),
}));

jest.mock('../src/services/alarmService', () => ({
  applyPendingActionsToMedications: jest.fn(list => ({
    nextList: list,
    changed: false,
  })),
  cancelAllMedicationAlarms: jest.fn().mockResolvedValue(undefined),
  consumePendingNativeAlarmActions: jest.fn().mockResolvedValue([]),
  initializeAlarmChannel: jest.fn().mockResolvedValue(undefined),
  reconcileScheduledMedicationAlarms: jest.fn().mockResolvedValue(undefined),
}));

const mockGetDeviceCoordinates = jest.fn();
const mockReverseGeocodeCoordinates = jest.fn();
const mockCheckPermission = jest.fn().mockResolvedValue('granted');

jest.mock('../src/services/locationService', () => {
  const actual = jest.requireActual('../src/services/locationService');
  return {
    ...actual,
    FOREGROUND_LOCATION_CHECK_INTERVAL_MS: 60 * 1000,
    checkForegroundLocationPermission: (...args: unknown[]) =>
      mockCheckPermission(...args),
    getDeviceCoordinates: (...args: unknown[]) =>
      mockGetDeviceCoordinates(...args),
    reverseGeocodeCoordinates: (...args: unknown[]) =>
      mockReverseGeocodeCoordinates(...args),
    isLocationPermissionPromptInFlight: () => false,
  };
});

const mockFetchAqiForCoordinates = jest.fn();

jest.mock('../src/services/aqiService', () => {
  const actual = jest.requireActual('../src/services/aqiService');
  return {
    ...actual,
    AQI_REFRESH_INTERVAL_MS: 60 * 60 * 1000,
    fetchAqiForCoordinates: (...args: unknown[]) =>
      mockFetchAqiForCoordinates(...args),
  };
});

async function flushMicrotasks(rounds: number = 6): Promise<void> {
  for (let i = 0; i < rounds; i++) {
    await Promise.resolve();
  }
}

describe('Coordinate-driven AQI tracking (1-min check, 1-hour same-coord refresh, Refresh cache)', () => {
  beforeEach(() => {
    jest.useFakeTimers();
    jest.setSystemTime(new Date('2026-12-19T09:00:00Z'));
    jest.clearAllMocks();
    mockCheckPermission.mockResolvedValue('granted');
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  test('verifies exact 1-minute coordinate check, 1-hour refresh interval, and coordinate proximity math', () => {
    expect(FOREGROUND_LOCATION_CHECK_INTERVAL_MS).toBe(60_000);
    expect(AQI_REFRESH_INTERVAL_MS).toBe(3_600_000);
    expect(COORDINATE_MATCH_THRESHOLD_METERS).toBe(500);

    // ~80m apart -> almost same
    expect(
      areCoordinatesAlmostSame(
        {latitude: 23.0225, longitude: 72.5714},
        {latitude: 23.0231, longitude: 72.5718},
      ),
    ).toBe(true);

    // ~1.5km apart -> different location
    expect(
      areCoordinatesAlmostSame(
        {latitude: 23.0225, longitude: 72.5714},
        {latitude: 23.036, longitude: 72.5714},
      ),
    ).toBe(false);
  });

  test('tracks coordinates every 1 min, skips fetch when almost same within 1h, refreshes at 1h, and respects Refresh rule', async () => {
    const coordA = {latitude: 23.0225, longitude: 72.5714};
    const coordANearby = {latitude: 23.0228, longitude: 72.5716}; // ~40m drift
    const coordB = {latitude: 23.12, longitude: 72.5714}; // ~10.8km away

    let currentCoords = coordA;
    mockGetDeviceCoordinates.mockImplementation(async () => currentCoords);
    mockReverseGeocodeCoordinates.mockImplementation(async coords => {
      if (coords.latitude > 23.08) {
        return {
          country: 'India',
          state: 'Gujarat',
          city: 'Gandhinagar',
        };
      }
      return {
        country: 'India',
        state: 'Gujarat',
        city: 'Ahmedabad',
      };
    });
    mockFetchAqiForCoordinates.mockImplementation(async coords => ({
      aqi: coords.latitude > 23.08 ? 95 : 162,
      city: '',
      state: '',
      country: '',
      location: {country: '', state: '', city: ''},
      advisory: getAqiAdvisory(coords.latitude > 23.08 ? 95 : 162),
      source: 'live',
      freshness: 'live',
      stationId: coords.latitude > 23.08 ? '11854' : '8192',
      stationName:
        coords.latitude > 23.08
          ? 'Sector-10, Gandhinagar, India'
          : 'Maninagar, Ahmedabad, India',
      updatedAt: new Date(Date.now()).toISOString(),
    }));

    let latestCtx!: ReturnType<typeof useApp>;
    function Harness() {
      latestCtx = useApp();
      return null;
    }

    let tree!: ReactTestRenderer;
    await act(async () => {
      tree = create(
        <AppProvider locationCheckIntervalMs={60_000}>
          <Harness />
        </AppProvider>,
      );
      await flushMicrotasks();
    });

    await act(async () => {
      await latestCtx.recheckPermissionAndServices();
      await flushMicrotasks(12);
    });

    // 1. Initial sync fetched AQI from coords & populated Country/State/City from coords
    expect(mockGetDeviceCoordinates).toHaveBeenCalledTimes(1);
    expect(mockFetchAqiForCoordinates).toHaveBeenCalledTimes(1);
    expect(mockReverseGeocodeCoordinates).toHaveBeenCalledTimes(1);
    expect(latestCtx.currentAqi?.aqi).toBe(162);
    expect(latestCtx.detectedLocation?.country).toBe('India');
    expect(latestCtx.detectedLocation?.state).toBe('Gujarat');
    expect(latestCtx.detectedLocation?.city).toBe('Ahmedabad');

    // 2. Move slightly (~40m jitter) and advance 3 minutes (3 x 1-minute checks)
    currentCoords = coordANearby;
    for (let m = 0; m < 3; m++) {
      await act(async () => {
        jest.advanceTimersByTime(60_000);
        await flushMicrotasks();
      });
    }

    // Coordinates checked every 1 minute, but AQI + Country/State/City NOT refetched!
    expect(mockGetDeviceCoordinates).toHaveBeenCalledTimes(4);
    expect(mockFetchAqiForCoordinates).toHaveBeenCalledTimes(1);
    expect(mockReverseGeocodeCoordinates).toHaveBeenCalledTimes(1);
    expect(latestCtx.currentAqi?.aqi).toBe(162);

    // 3. Manual Refresh while coordinates are still almost same (< 500m, < 1 hour) -> keeps old data
    await act(async () => {
      await latestCtx.switchToDetectedLocation();
      await flushMicrotasks();
    });
    expect(mockGetDeviceCoordinates).toHaveBeenCalledTimes(5);
    expect(mockFetchAqiForCoordinates).toHaveBeenCalledTimes(1);
    expect(mockReverseGeocodeCoordinates).toHaveBeenCalledTimes(1);
    expect(latestCtx.currentAqi?.aqi).toBe(162);

    // 4. Advance past 1 hour (57 more minutes) at almost-same coordinates -> 1-hour refresh runs!
    for (let m = 0; m < 57; m++) {
      await act(async () => {
        jest.advanceTimersByTime(60_000);
        await flushMicrotasks();
      });
    }
    expect(mockFetchAqiForCoordinates).toHaveBeenCalledTimes(2);
    expect(mockReverseGeocodeCoordinates).toHaveBeenCalledTimes(2);

    // 5. Move > 500m to Gandhinagar & tap Refresh -> immediately fetches new AQI + updates Country/State/City
    currentCoords = coordB;
    await act(async () => {
      await latestCtx.switchToDetectedLocation();
      await flushMicrotasks();
    });
    expect(mockFetchAqiForCoordinates).toHaveBeenCalledTimes(3);
    expect(mockReverseGeocodeCoordinates).toHaveBeenCalledTimes(3);
    expect(latestCtx.currentAqi?.aqi).toBe(95);
    expect(latestCtx.detectedLocation?.city).toBe('Gandhinagar');

    await act(async () => {
      tree.unmount();
    });
  });
});

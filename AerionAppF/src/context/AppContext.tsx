import AsyncStorage from '@react-native-async-storage/async-storage';
import React, {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {AppState, type AppStateStatus} from 'react-native';
import {isFirebaseConfigured} from '../config/firebaseConfig';
import {recordAqiHistoryEntry} from '../services/reportHistoryService';
import {
  applyPendingActionsToMedications,
  cancelAllMedicationAlarms,
  consumePendingNativeAlarmActions,
  setFallbackAlarmActionHandler,
  subscribeToNativeAlarmChanges,
  syncMedicationAlarms,
  type NativePendingAlarmAction,
} from '../services/alarmService';
import {
  AQI_REFRESH_INTERVAL_MS,
  isAqiServiceError,
  evaluateReadingFreshness,
  fetchAqiForCoordinates,
  fetchAqiForLocation,
  formatAreaLabelFromStation,
  isAqiReadingFresh,
} from '../services/aqiService';
import {
  completePatientOnboarding,
  getActiveSession,
  getPatientProfile,
  logoutSession,
  saveActiveSession,
  saveCaretakers,
  saveMedications,
  subscribeToPatientProfile,
  updateCaretakerOwnName,
  updatePatientProfile,
  type OnboardingPayload,
} from '../services/firebase';
import {
  FOREGROUND_LOCATION_CHECK_INTERVAL_MS,
  isLocationServiceError,
  checkForegroundLocationPermission,
  getApproximateCoordinatesFromIp,
  getDeviceCoordinates,
  isLocationPermissionPromptInFlight,
  requestForegroundLocationPermission,
  reverseGeocodeCoordinates,
} from '../services/locationService';
import type {
  AqiReading,
  AuthSession,
  Caretaker,
  GeoCoordinates,
  LocationData,
  LocationPermissionStatus,
  MedicationItem,
  PatientProfile,
} from '../types/models';
import {
  areCoordinatesAlmostSame,
  areLocationsSameArea,
  COORDINATE_MATCH_THRESHOLD_METERS,
  normalizeLocationIdentifiers,
} from '../utils/locationMatch';

export type ActiveLocationMode = 'gps' | 'manual';

interface AppContextValue {
  isReady: boolean;
  isFirebaseLive: boolean;
  session: AuthSession | null;
  patient: PatientProfile | null;
  locationPermission: LocationPermissionStatus;
  locationMode: ActiveLocationMode;
  detectedLocation: LocationData | null;
  manualLocation: LocationData | null;
  currentAqi: AqiReading | null;
  loadingLocation: boolean;
  loadingAqi: boolean;
  locationError: string | null;
  aqiError: string | null;
  locationCheckIntervalMs: number;
  recheckPermissionAndServices: () => Promise<LocationPermissionStatus>;
  requestForegroundLocation: () => Promise<LocationPermissionStatus>;
  verifyLocationBeforeAuth: () => Promise<boolean>;
  syncLocationAndAqi: (options?: {
    forceAqiRefresh?: boolean;
    silent?: boolean;
  }) => Promise<void>;
  selectManualLocation: (location: LocationData) => Promise<void>;
  switchToDetectedLocation: (forceAqiRefresh?: boolean) => Promise<void>;
  setSessionAndPatient: (
    nextSession: AuthSession,
    nextPatient: PatientProfile,
  ) => void;
  refreshPatient: () => Promise<PatientProfile | null>;
  submitOnboarding: (payload: OnboardingPayload) => Promise<PatientProfile>;
  updateProfile: (updates: Partial<PatientProfile>) => Promise<PatientProfile>;
  updateCaretakers: (caretakers: Caretaker[]) => Promise<PatientProfile>;
  updateMedications: (medications: MedicationItem[]) => Promise<PatientProfile>;
  updateCaretakerName: (
    nameInput:
      | string
      | {firstName: string; middleName?: string; lastName?: string},
  ) => Promise<Caretaker>;
  signOut: () => Promise<void>;
}

const AppContext = createContext<AppContextValue | undefined>(undefined);

const MIN_FOREGROUND_RESUME_GAP_MS = 30_000;
const CACHED_PATIENT_STORAGE_KEY = '@aerion:cached_patient_v1';

export function AppProvider({
  children,
  locationCheckIntervalMs = FOREGROUND_LOCATION_CHECK_INTERVAL_MS,
}: {
  children: React.ReactNode;
  locationCheckIntervalMs?: number;
}) {
  const [isReady, setIsReady] = useState(false);
  const [session, setSession] = useState<AuthSession | null>(null);
  const [patient, setPatient] = useState<PatientProfile | null>(null);

  // Foreground permission & ephemeral in-memory location + AQI state (never persisted to disk/Firebase)
  const [locationPermission, setLocationPermission] =
    useState<LocationPermissionStatus>('checking');
  const [locationMode, setLocationMode] = useState<ActiveLocationMode>('gps');
  const [detectedLocation, setDetectedLocation] = useState<LocationData | null>(
    null,
  );
  const [manualLocation, setManualLocation] = useState<LocationData | null>(
    null,
  );
  const [currentAqi, setCurrentAqi] = useState<AqiReading | null>(null);
  const [loadingLocation, setLoadingLocation] = useState(false);
  const [loadingAqi, setLoadingAqi] = useState(false);
  const [locationError, setLocationError] = useState<string | null>(null);
  const [aqiError, setAqiError] = useState<string | null>(null);

  const currentAqiRef = useRef<AqiReading | null>(null);
  currentAqiRef.current = currentAqi;

  const detectedLocationRef = useRef<LocationData | null>(null);
  detectedLocationRef.current = detectedLocation;

  const sessionRef = useRef<AuthSession | null>(null);
  sessionRef.current = session;

  const patientRef = useRef<PatientProfile | null>(null);
  patientRef.current = patient;

  const locationModeRef = useRef<ActiveLocationMode>(locationMode);
  locationModeRef.current = locationMode;

  const manualLocationRef = useRef<LocationData | null>(manualLocation);
  manualLocationRef.current = manualLocation;

  const lastCoordsRef = useRef<GeoCoordinates | null>(null);
  const lastFetchedAqiCoordsRef = useRef<GeoCoordinates | null>(null);
  const lastFetchedAqiAtMsRef = useRef<number | null>(null);
  const lastNoStationAtMsRef = useRef<number | null>(null);
  const lastForegroundSyncAtRef = useRef<number>(0);
  const appStateRef = useRef<AppStateStatus>(AppState.currentState);
  const syncInFlightRef = useRef<Promise<void> | null>(null);
  const lastAlarmSyncSignatureRef = useRef<string | null>(null);
  const pendingMedSaveCountRef = useRef<number>(0);

  const syncDeviceAlarmsForRole = useCallback(
    async (
      role: AuthSession['role'] | undefined | null,
      medications: MedicationItem[] | undefined | null,
    ) => {
      if (role !== 'patient') {
        if (lastAlarmSyncSignatureRef.current === '__cleared__') {
          return;
        }
        lastAlarmSyncSignatureRef.current = '__cleared__';
        await cancelAllMedicationAlarms();
        return;
      }

      const list = medications ?? [];
      const sig = JSON.stringify(
        list.map(m => [
          m.id,
          m.name,
          m.dosageType,
          m.time,
          m.isEnabled,
          m.reminderType ?? 'alarm',
          m.repeatMode ?? 'daily',
          (m.repeatDays ?? []).join(','),
        ]),
      );
      if (sig === lastAlarmSyncSignatureRef.current) {
        return;
      }
      lastAlarmSyncSignatureRef.current = sig;
      await syncMedicationAlarms(list);
    },
    [],
  );

  const applyPendingNativeActionsToProfile = useCallback(
    async (
      baseProfile?: PatientProfile | null,
      explicitActions?: NativePendingAlarmAction[],
    ): Promise<PatientProfile | null> => {
      const targetProfile = baseProfile ?? patientRef.current;
      const activeSession = sessionRef.current;
      if (
        !targetProfile ||
        !activeSession?.authUid ||
        activeSession.role !== 'patient'
      ) {
        return targetProfile ?? null;
      }

      const actions =
        explicitActions ?? (await consumePendingNativeAlarmActions());
      if (actions.length === 0) {
        return targetProfile;
      }

      const {nextList, changed} = applyPendingActionsToMedications(
        targetProfile.medications ?? [],
        actions,
      );
      if (!changed) {
        return targetProfile;
      }

      const nextProfile: PatientProfile = {
        ...targetProfile,
        medications: nextList,
        updatedAt: new Date().toISOString(),
      };
      setPatient(nextProfile);
      pendingMedSaveCountRef.current += 1;
      saveMedications(activeSession.authUid, nextList, nextProfile)
        .then(updated => {
          setPatient(updated);
        })
        .catch(() => {})
        .finally(() => {
          pendingMedSaveCountRef.current = Math.max(
            0,
            pendingMedSaveCountRef.current - 1,
          );
        });
      return nextProfile;
    },
    [],
  );

  const buildPersistableLocation = useCallback(
    (loc: LocationData, stationId?: string): LocationData => {
      const clean: LocationData = {
        country: loc.country.trim(),
        state: loc.state.trim(),
        city: loc.city.trim(),
      };
      if (loc.countryCode?.trim()) {
        clean.countryCode = loc.countryCode.trim();
      }
      if (loc.regionCode?.trim()) {
        clean.regionCode = loc.regionCode.trim();
      }
      if (loc.placeId?.trim()) {
        clean.placeId = loc.placeId.trim();
      }
      if (loc.parentCity?.trim()) {
        clean.parentCity = loc.parentCity.trim();
      }
      if (loc.aqiMatchScope) {
        clean.aqiMatchScope = loc.aqiMatchScope;
      }
      if (loc.aqiMatchNotice?.trim()) {
        clean.aqiMatchNotice = loc.aqiMatchNotice.trim();
      }
      const sid = (stationId ?? loc.stationId)?.trim();
      if (sid) {
        clean.stationId = sid;
      }
      return clean;
    },
    [],
  );

  const syncPatientLiveArea = useCallback(
    async (resolved: LocationData, stationId?: string) => {
      const activeSession = sessionRef.current;
      const activePatient = patientRef.current;
      if (
        !activeSession?.authUid ||
        activeSession.role !== 'patient' ||
        !activePatient
      ) {
        return;
      }
      const nextArea = buildPersistableLocation(resolved, stationId);
      const prevArea = activePatient.currentLocation;
      const areaChanged = !areLocationsSameArea(nextArea, prevArea);
      const stationChanged =
        Boolean(nextArea.stationId) &&
        nextArea.stationId !== prevArea?.stationId;

      if (!areaChanged && !stationChanged) {
        return;
      }
      try {
        const updated = await updatePatientProfile(activeSession.authUid, {
          currentLocation: nextArea,
        });
        setPatient(updated);
      } catch {
        // Non-fatal: keep in-memory AQI working even if profile sync temporarily fails
      }
    },
    [buildPersistableLocation],
  );

  useEffect(() => {
    let mounted = true;
    (async () => {
      try {
        const storedSession = await getActiveSession();
        if (storedSession && mounted) {
          // Immediately keep the user signed in from local cache so offline/slow launches
          // never bounce back to Patient Login / Caregiver Login.
          setSession(storedSession);
          try {
            const rawPatient = await AsyncStorage.getItem(
              CACHED_PATIENT_STORAGE_KEY,
            );
            if (rawPatient && mounted) {
              const cached = JSON.parse(rawPatient) as PatientProfile;
              if (cached && cached.authUid === storedSession.authUid) {
                setPatient(cached);
              }
            }
          } catch {
            // Non-fatal cache read
          }

          // Mark app ready immediately if we already have cached profile, then refresh in background
          try {
            const loadedPatient = await getPatientProfile(storedSession.authUid);
            if (loadedPatient && mounted) {
              setPatient(loadedPatient);
              AsyncStorage.setItem(
                CACHED_PATIENT_STORAGE_KEY,
                JSON.stringify(loadedPatient),
              ).catch(() => {});
            }
          } catch {
            // Preserve storedSession and cached patient on transient network/Firestore errors
          }
        }
      } catch {
        // Start clean at splash/role selection only if reading stored session itself failed
      } finally {
        if (mounted) {
          setIsReady(true);
        }
      }
    })();

    return () => {
      mounted = false;
    };
  }, []);

  useEffect(() => {
    if (session?.authUid && patient && patient.authUid === session.authUid) {
      AsyncStorage.setItem(
        CACHED_PATIENT_STORAGE_KEY,
        JSON.stringify(patient),
      ).catch(() => {});
    }
  }, [session?.authUid, patient]);

  useEffect(() => {
    if (currentAqi && Number.isFinite(currentAqi.aqi)) {
      recordAqiHistoryEntry({
        aqi: currentAqi.aqi,
        category: currentAqi.advisory?.category ?? '',
        city: currentAqi.location?.city ?? '',
        state: currentAqi.location?.state ?? '',
      }).catch(() => {});
    }
  }, [currentAqi]);

  useEffect(() => {
    if (!isReady) {
      return;
    }
    if (session?.role === 'patient') {
      applyPendingNativeActionsToProfile()
        .then(resolved => {
          const meds = resolved?.medications ?? patient?.medications;
          return syncDeviceAlarmsForRole(session?.role, meds);
        })
        .catch(() => {});
    } else {
      syncDeviceAlarmsForRole(session?.role, patient?.medications).catch(
        () => {},
      );
    }
  }, [
    isReady,
    session?.role,
    patient?.medications,
    syncDeviceAlarmsForRole,
    applyPendingNativeActionsToProfile,
  ]);

  useEffect(() => {
    if (!isReady || session?.role !== 'patient') {
      return;
    }
    const unsubNative = subscribeToNativeAlarmChanges(() => {
      applyPendingNativeActionsToProfile().catch(() => {});
    });
    setFallbackAlarmActionHandler(action => {
      applyPendingNativeActionsToProfile(undefined, [action]).catch(() => {});
    });
    return () => {
      unsubNative();
      setFallbackAlarmActionHandler(null);
    };
  }, [isReady, session?.role, applyPendingNativeActionsToProfile]);

  useEffect(() => {
    if (!session?.authUid) {
      return;
    }
    const unsubscribe = subscribeToPatientProfile(
      session.authUid,
      updatedProfile => {
        const nextProfile =
          session.role === 'patient' &&
          pendingMedSaveCountRef.current > 0 &&
          patientRef.current
            ? {...updatedProfile, medications: patientRef.current.medications}
            : updatedProfile;
        setPatient(nextProfile);
        if (session.role === 'patient') {
          syncDeviceAlarmsForRole(
            'patient',
            nextProfile.medications ?? [],
          ).catch(() => {});
        }
      },
    );
    return unsubscribe;
  }, [session?.authUid, session?.role, syncDeviceAlarmsForRole]);

  const applyReadingSafely = useCallback(
    (nextReading: AqiReading | null, nextError: string | null) => {
      setCurrentAqi(nextReading);
      setAqiError(nextError);
      if (nextReading && Number.isFinite(nextReading.aqi)) {
        AsyncStorage.setItem(
          '@aerion/cached_aqi_v1',
          JSON.stringify(nextReading),
        ).catch(() => {});
      }
    },
    [],
  );

  // Hydrate last valid AQI snapshot immediately on app launch so the card is never blank
  useEffect(() => {
    let alive = true;
    AsyncStorage.getItem('@aerion/cached_aqi_v1')
      .then(raw => {
        if (!alive || !raw) {
          return;
        }
        const parsed = JSON.parse(raw) as AqiReading;
        if (parsed && Number.isFinite(parsed.aqi) && !currentAqiRef.current) {
          setCurrentAqi(parsed);
          if (parsed.location && !detectedLocationRef.current) {
            setDetectedLocation(parsed.location);
          }
        }
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const handleFailedRefreshForSameArea = useCallback((err: unknown) => {
    const msg =
      err instanceof Error
        ? err.message
        : 'Unable to refresh live AQI right now.';
    const existing = currentAqiRef.current;
    if (existing) {
      // Mark existing data stale rather than keeping a "live" badge on outdated readings
      setCurrentAqi({
        ...existing,
        source: 'fallback',
        freshness: 'stale',
      });
    }
    setAqiError(msg);
  }, []);

  /**
   * Tracks live device coordinates every 1 minute (and on Refresh/resume):
   * - Coordinates drive AQI + pollutant data directly without exposing raw coords on UI.
   * - Reverse geocoding fills ONLY the Country, State, City display variables from live coords.
   * - If coordinates are almost unchanged (<= 500m) within 1 hour, keeps existing data
   *   with zero AQI/geocode fetches (including on Refresh). After 1 hour or when moved,
   *   fetches fresh AQI + pollutants and refreshes Country, State, City from coordinates.
   */
  const syncLocationAndAqi = useCallback(
    async (
      options: {forceAqiRefresh?: boolean; silent?: boolean} = {},
    ): Promise<void> => {
      if (syncInFlightRef.current) {
        return syncInFlightRef.current;
      }

      const task = (async () => {
        if (sessionRef.current?.role === 'caretaker') {
          return;
        }
        const forceRefresh = Boolean(options.forceAqiRefresh);
        const silent = Boolean(options.silent);
        lastForegroundSyncAtRef.current = Date.now();

        if (locationModeRef.current === 'manual' && manualLocationRef.current) {
          const targetLoc = manualLocationRef.current;
          const evaluated = evaluateReadingFreshness(currentAqiRef.current);
          const sameManual = areLocationsSameArea(
            targetLoc,
            evaluated?.location,
          );

          if (
            sameManual &&
            evaluated &&
            !forceRefresh &&
            isAqiReadingFresh(evaluated)
          ) {
            return;
          }

          setLoadingAqi(true);
          try {
            const nextReading = await fetchAqiForLocation(targetLoc);
            applyReadingSafely(nextReading, null);
          } catch (err) {
            if (sameManual) {
              handleFailedRefreshForSameArea(err);
            } else {
              applyReadingSafely(
                null,
                err instanceof Error
                  ? err.message
                  : 'Unable to load AQI for selected city.',
              );
            }
          } finally {
            setLoadingAqi(false);
          }
          return;
        }

        // GPS coordinate-first foreground tracking
        const hasExistingSnapshot = Boolean(
          currentAqiRef.current && detectedLocationRef.current,
        );
        if (!silent || !hasExistingSnapshot) {
          setLoadingLocation(true);
        }

        let coords: GeoCoordinates;
        try {
          coords = await getDeviceCoordinates({
            maximumAgeMs: silent ? 25_000 : 5_000,
          });
          lastCoordsRef.current = coords;
          setLocationError(null);
        } catch (err) {
          if (isLocationServiceError(err)) {
            setLocationError(err.message);
            if (err.code === 'permission-blocked') {
              setLocationPermission('blocked');
              setLoadingLocation(false);
              return;
            }
          } else {
            setLocationError(
              'Unable to detect your current location right now.',
            );
          }

          // Fallback when indoor GPS/PlayServices times out while location permission is granted:
          // keep showing real local AQI via approximate IP coordinates or saved city instead of blanking out!
          setLoadingLocation(false);
          setLoadingAqi(true);
          try {
            const ipCoords = await getApproximateCoordinatesFromIp();
            if (ipCoords) {
              let ipGeoLoc: LocationData | null = null;
              try {
                ipGeoLoc = await reverseGeocodeCoordinates(ipCoords);
              } catch {
                ipGeoLoc = null;
              }
              const targetLoc = ipGeoLoc ??
                detectedLocationRef.current ??
                patientRef.current?.currentLocation ?? {
                  country: '',
                  state: '',
                  city: '',
                };
              const ipReading = await fetchAqiForCoordinates(
                ipCoords,
                targetLoc,
                {resolveNearestAreaLabel: false},
              );
              const finalIpLoc: LocationData = {
                ...(ipGeoLoc ?? targetLoc),
                ...(ipReading.stationId ? {stationId: ipReading.stationId} : {}),
                city:
                  (ipGeoLoc ?? targetLoc).city ||
                  formatAreaLabelFromStation(
                    ipReading.stationName,
                    targetLoc.country,
                    targetLoc.state,
                  ) ||
                  'Current Area',
              };
              setDetectedLocation(finalIpLoc);
              applyReadingSafely(
                {...ipReading, location: finalIpLoc},
                null,
              );
              setLocationError(null);
              setLoadingAqi(false);
              return;
            }
          } catch {
            // Continue to saved profile city fallback
          }

          const savedCity =
            detectedLocationRef.current ?? patientRef.current?.currentLocation;
          if (savedCity?.city?.trim()) {
            try {
              const cityReading = await fetchAqiForLocation(savedCity);
              applyReadingSafely(cityReading, null);
              setLocationError(null);
              setLoadingAqi(false);
              return;
            } catch {
              // Keep existing cached reading below
            }
          }
          setLoadingAqi(false);

          if (currentAqiRef.current) {
            setCurrentAqi({
              ...currentAqiRef.current,
              source: 'fallback' as const,
              freshness: 'stale' as const,
            });
          }
          setLoadingAqi(false);
          return;
        }
        setLoadingLocation(false);

        const prevCoords = lastFetchedAqiCoordsRef.current;
        const currentDisplayed = evaluateReadingFreshness(
          currentAqiRef.current,
        );
        const existingLoc =
          detectedLocationRef.current ?? currentDisplayed?.location ?? null;
        const sameCoordinates =
          prevCoords !== null &&
          areCoordinatesAlmostSame(
            coords,
            prevCoords,
            COORDINATE_MATCH_THRESHOLD_METERS,
          );
        const fetchedAtMs =
          lastFetchedAqiAtMsRef.current ?? lastNoStationAtMsRef.current ?? NaN;
        const withinOneHour =
          Number.isFinite(fetchedAtMs) &&
          Date.now() - fetchedAtMs < AQI_REFRESH_INTERVAL_MS;
        const hasKnownNoStation =
          lastNoStationAtMsRef.current !== null && currentDisplayed === null;

        if (
          !forceRefresh &&
          sameCoordinates &&
          withinOneHour &&
          existingLoc &&
          (currentDisplayed || hasKnownNoStation)
        ) {
          // Coordinates are almost identical and within 1 hour: keep old data cleanly (no API calls)
          if (currentDisplayed) {
            if (currentDisplayed !== currentAqiRef.current) {
              setCurrentAqi(currentDisplayed);
            }
            syncPatientLiveArea(existingLoc, currentDisplayed.stationId);
            setAqiError(null);
          }
          return;
        }

        // Coordinates changed OR >= 1 hour elapsed OR initial load -> resolve Country/State/City
        // hierarchy from coordinates first, then fetch AQI strictly for that area -> parent city.
        setLoadingAqi(true);
        try {
          let resolvedGeoLoc: LocationData | null = null;
          try {
            resolvedGeoLoc = await reverseGeocodeCoordinates(coords);
          } catch {
            resolvedGeoLoc = null;
          }

          const targetLocForAqi: LocationData = resolvedGeoLoc ??
            existingLoc ?? {
              country: '',
              state: '',
              city: '',
            };

          try {
            const rawReading = await fetchAqiForCoordinates(
              coords,
              targetLocForAqi,
              {
                resolveNearestAreaLabel: false,
              },
            );
            const fallbackAreaCity = formatAreaLabelFromStation(
              rawReading.stationName,
              existingLoc?.country,
              existingLoc?.state,
            );
            const displayLocBase: LocationData = resolvedGeoLoc ??
              existingLoc ?? {
                country: '',
                state: '',
                city: fallbackAreaCity || 'Current Area',
              };
            const finalLoc: LocationData = {
              ...displayLocBase,
              ...(rawReading.stationId
                ? {stationId: rawReading.stationId}
                : {}),
              ...(rawReading.matchScope
                ? {aqiMatchScope: rawReading.matchScope}
                : {}),
              ...(rawReading.sourceNotice
                ? {aqiMatchNotice: rawReading.sourceNotice}
                : {}),
            };

            const finalReading: AqiReading = {
              ...rawReading,
              city: finalLoc.city,
              state: finalLoc.state,
              country: finalLoc.country,
              location: finalLoc,
            };

            lastFetchedAqiCoordsRef.current = coords;
            lastFetchedAqiAtMsRef.current = Date.now();
            lastNoStationAtMsRef.current = null;
            setDetectedLocation(finalLoc);
            applyReadingSafely(finalReading, null);
            syncPatientLiveArea(finalLoc, rawReading.stationId);
          } catch (err) {
            if (resolvedGeoLoc) {
              setDetectedLocation(resolvedGeoLoc);
              syncPatientLiveArea(resolvedGeoLoc);
            }
            if (isAqiServiceError(err) && err.code === 'proxy-unconfigured') {
              applyReadingSafely(null, err.message);
            } else if (isAqiServiceError(err) && err.code === 'no-station') {
              lastFetchedAqiCoordsRef.current = coords;
              lastFetchedAqiAtMsRef.current = null;
              lastNoStationAtMsRef.current = Date.now();
              applyReadingSafely(null, err.message);
            } else if (sameCoordinates && currentDisplayed) {
              handleFailedRefreshForSameArea(err);
            } else {
              lastFetchedAqiCoordsRef.current = null;
              lastFetchedAqiAtMsRef.current = null;
              lastNoStationAtMsRef.current = null;
              applyReadingSafely(
                null,
                err instanceof Error
                  ? err.message
                  : 'No live AQI data available for this area or its city.',
              );
            }
          }
        } finally {
          setLoadingAqi(false);
        }
      })().finally(() => {
        if (syncInFlightRef.current === task) {
          syncInFlightRef.current = null;
        }
      });

      syncInFlightRef.current = task;
      return task;
    },
    [applyReadingSafely, handleFailedRefreshForSameArea, syncPatientLiveArea],
  );

  /**
   * Silently checks current foreground permission status without blocking app launch
   * on a slow GPS hardware fix; background sync updates services-disabled if GPS is off.
   */
  const recheckPermissionAndServices =
    useCallback(async (): Promise<LocationPermissionStatus> => {
      const status = await checkForegroundLocationPermission();
      if (status !== 'granted') {
        setLocationPermission(prev =>
          status === 'denied' && prev === 'blocked' ? 'blocked' : status,
        );
        return status;
      }

      setLocationPermission('granted');
      setLocationError(null);
      return 'granted';
    }, []);

  const requestForegroundLocation =
    useCallback(async (): Promise<LocationPermissionStatus> => {
      setLocationPermission('checking');
      try {
        const status = await requestForegroundLocationPermission();
        setLocationPermission(status);
        if (status === 'granted') {
          setLocationError(null);
        }
        return status;
      } catch {
        setLocationPermission('denied');
        return 'denied';
      }
    }, []);

  /**
   * Verifies before authentication that foreground location permission is granted AND
   * device Location Services are active; otherwise locks the screen on LocationPermissionGate.
   */
  const verifyLocationBeforeAuth = useCallback(async (): Promise<boolean> => {
    const status = await checkForegroundLocationPermission();
    if (status !== 'granted') {
      setLocationPermission(prev =>
        status === 'denied' && prev === 'blocked' ? 'blocked' : status,
      );
      return false;
    }

    try {
      const coords = await getDeviceCoordinates();
      lastCoordsRef.current = coords;
      setLocationPermission('granted');
      setLocationError(null);
      return true;
    } catch (err) {
      if (isLocationServiceError(err)) {
        if (err.code === 'permission-blocked') {
          setLocationError(err.message);
          setLocationPermission('blocked');
          return false;
        }
        if (err.code === 'module-unlinked') {
          setLocationError(err.message);
          setLocationPermission('unavailable');
          return false;
        }
      }
      // OS permission is already granted — never block the user with the permission gate again.
      setLocationPermission('granted');
      return true;
    }
  }, []);

  // Sync pre-detected coarse city/state/country (+ public station ID) once a patient session starts
  useEffect(() => {
    if (
      session?.role === 'patient' &&
      patient &&
      detectedLocation &&
      currentAqi?.stationId
    ) {
      syncPatientLiveArea(detectedLocation, currentAqi.stationId);
    } else if (session?.role === 'patient' && patient && detectedLocation) {
      syncPatientLiveArea(detectedLocation);
    }
  }, [
    session?.authUid,
    session?.role,
    patient,
    detectedLocation,
    currentAqi?.stationId,
    syncPatientLiveArea,
  ]);

  // Initial check on grant + AppState foreground resume + 1-minute periodic coordinate check
  useEffect(() => {
    if (locationPermission !== 'granted' || session?.role === 'caretaker') {
      return;
    }

    syncLocationAndAqi();

    const isForegroundAppState = (state: AppStateStatus | null | undefined) =>
      state !== 'background' && state !== 'inactive';

    let intervalId: ReturnType<typeof setInterval> | null = null;
    const startForegroundInterval = () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
      intervalId = setInterval(() => {
        if (isForegroundAppState(appStateRef.current)) {
          syncLocationAndAqi({silent: true});
        }
      }, locationCheckIntervalMs);
    };

    if (isForegroundAppState(appStateRef.current)) {
      startForegroundInterval();
    }

    const appSub = AppState.addEventListener('change', nextState => {
      const prev = appStateRef.current;
      appStateRef.current = nextState;

      if (nextState === 'active') {
        startForegroundInterval();
        if (
          prev !== 'active' &&
          sessionRef.current?.authUid &&
          sessionRef.current.role === 'patient'
        ) {
          Promise.all([
            consumePendingNativeAlarmActions(),
            getPatientProfile(sessionRef.current.authUid),
          ])
            .then(([pendingActions, fresh]) => {
              const base = fresh ?? patientRef.current;
              if (!base) {
                return null;
              }
              return {
                base,
                ...applyPendingActionsToMedications(
                  base.medications ?? [],
                  pendingActions,
                ),
              };
            })
            .then(merged => {
              if (!merged) {
                return;
              }
              if (merged.changed && sessionRef.current?.authUid) {
                const updatedProfile: PatientProfile = {
                  ...merged.base,
                  medications: merged.nextList,
                  updatedAt: new Date().toISOString(),
                };
                setPatient(updatedProfile);
                saveMedications(
                  sessionRef.current.authUid,
                  merged.nextList,
                  updatedProfile,
                ).catch(() => {});
              } else if (pendingMedSaveCountRef.current === 0) {
                setPatient(merged.base);
                syncDeviceAlarmsForRole('patient', merged.nextList).catch(
                  () => {},
                );
              }
            })
            .catch(() => {});
        }
        if (prev !== 'active' && !isLocationPermissionPromptInFlight()) {
          // Always re-check OS permission immediately on resume so revoking locks auth/app
          checkForegroundLocationPermission().then(status => {
            if (status !== 'granted') {
              setLocationPermission(s =>
                status === 'denied' && s === 'blocked' ? 'blocked' : status,
              );
              return;
            }
            const elapsed = Date.now() - lastForegroundSyncAtRef.current;
            if (elapsed >= MIN_FOREGROUND_RESUME_GAP_MS) {
              syncLocationAndAqi({silent: true});
            }
          });
        }
      } else if (intervalId !== null) {
        clearInterval(intervalId);
        intervalId = null;
      }
    });

    return () => {
      if (intervalId !== null) {
        clearInterval(intervalId);
      }
      appSub?.remove?.();
    };
  }, [
    locationPermission,
    locationCheckIntervalMs,
    session?.role,
    syncLocationAndAqi,
    syncDeviceAlarmsForRole,
  ]);

  const selectManualLocation = useCallback(
    async (loc: LocationData): Promise<void> => {
      const normalized = normalizeLocationIdentifiers(loc);
      locationModeRef.current = 'manual';
      manualLocationRef.current = normalized;
      setLocationMode('manual');
      setManualLocation(normalized);

      const evaluated = evaluateReadingFreshness(currentAqiRef.current);
      if (
        evaluated &&
        areLocationsSameArea(normalized, evaluated.location) &&
        isAqiReadingFresh(evaluated)
      ) {
        return;
      }

      setLoadingAqi(true);
      try {
        const reading = await fetchAqiForLocation(normalized);
        applyReadingSafely(reading, null);
      } catch (err) {
        applyReadingSafely(
          null,
          err instanceof Error
            ? err.message
            : 'Unable to load AQI for selected location.',
        );
      } finally {
        setLoadingAqi(false);
      }
    },
    [applyReadingSafely],
  );

  const switchToDetectedLocation = useCallback(
    async (forceAqiRefresh: boolean = false): Promise<void> => {
      locationModeRef.current = 'gps';
      manualLocationRef.current = null;
      setLocationMode('gps');
      setManualLocation(null);
      await syncLocationAndAqi({forceAqiRefresh});
    },
    [syncLocationAndAqi],
  );

  const setSessionAndPatient = useCallback(
    (nextSession: AuthSession, nextPatient: PatientProfile) => {
      lastAlarmSyncSignatureRef.current = null;
      setSession(nextSession);
      setPatient(nextPatient);
      syncDeviceAlarmsForRole(
        nextSession.role,
        nextPatient.medications ?? [],
      ).catch(() => {});
    },
    [syncDeviceAlarmsForRole],
  );

  const refreshPatient =
    useCallback(async (): Promise<PatientProfile | null> => {
      if (!session?.authUid) {
        return null;
      }
      const fresh = await getPatientProfile(session.authUid);
      if (fresh) {
        setPatient(fresh);
        return fresh;
      }
      return null;
    }, [session?.authUid]);

  const submitOnboarding = useCallback(
    async (payload: OnboardingPayload) => {
      if (!session?.authUid) {
        throw new Error('No active patient session.');
      }
      const updated = await completePatientOnboarding(session.authUid, payload);
      setPatient(updated);
      return updated;
    },
    [session?.authUid],
  );

  const updateProfile = useCallback(
    async (updates: Partial<PatientProfile>) => {
      if (!session?.authUid) {
        throw new Error('No active patient session.');
      }
      const updated = await updatePatientProfile(session.authUid, updates);
      setPatient(updated);
      return updated;
    },
    [session?.authUid],
  );

  const updateCaretakers = useCallback(
    async (caretakers: Caretaker[]) => {
      if (!session?.authUid) {
        throw new Error('No active patient session.');
      }
      const updated = await saveCaretakers(session.authUid, caretakers);
      setPatient(updated);
      return updated;
    },
    [session?.authUid],
  );

  const updateMedications = useCallback(
    async (medications: MedicationItem[]) => {
      if (!session?.authUid) {
        throw new Error('No active patient session.');
      }

      const prevPatient = patientRef.current;
      const optimisticPatient: PatientProfile | null = prevPatient
        ? {
            ...prevPatient,
            medications,
            updatedAt: new Date().toISOString(),
          }
        : null;

      // Update UI and arm real native device alarms immediately in a single click
      if (optimisticPatient) {
        setPatient(optimisticPatient);
      }
      await syncDeviceAlarmsForRole(session.role, medications).catch(() => {});

      if (session.role === 'patient') {
        // Persist in background for patient so slow/offline networks never freeze the modal spinner
        pendingMedSaveCountRef.current += 1;
        saveMedications(session.authUid, medications, optimisticPatient)
          .then(updated => {
            setPatient(updated);
          })
          .catch(() => {})
          .finally(() => {
            pendingMedSaveCountRef.current = Math.max(
              0,
              pendingMedSaveCountRef.current - 1,
            );
          });
        return (
          optimisticPatient ??
          (await saveMedications(session.authUid, medications, prevPatient))
        );
      }

      // Caretaker saves sync to Firestore (fast long-polling + bounded timeout) so the patient receives them
      try {
        const updated = await saveMedications(
          session.authUid,
          medications,
          optimisticPatient ?? prevPatient,
        );
        setPatient(updated);
        return updated;
      } catch (err) {
        if (prevPatient) {
          setPatient(prevPatient);
        }
        throw err;
      }
    },
    [session?.authUid, session?.role, syncDeviceAlarmsForRole],
  );

  const updateCaretakerName = useCallback(
    async (
      nameInput:
        | string
        | {firstName: string; middleName?: string; lastName?: string},
    ) => {
      if (
        !session?.authUid ||
        session.role !== 'caretaker' ||
        !session.caretaker
      ) {
        throw new Error('No active caregiver session.');
      }
      const res = await updateCaretakerOwnName(
        session.authUid,
        session.caretaker.id,
        nameInput,
      );
      const nextSession: AuthSession = {
        ...session,
        caretaker: res.caretaker,
      };
      setPatient(res.patient);
      setSession(nextSession);
      await saveActiveSession(nextSession);
      return res.caretaker;
    },
    [session],
  );

  const signOut = useCallback(async () => {
    await cancelAllMedicationAlarms().catch(() => {});
    lastAlarmSyncSignatureRef.current = '__cleared__';
    await logoutSession();
    await AsyncStorage.removeItem(CACHED_PATIENT_STORAGE_KEY).catch(() => {});
    lastCoordsRef.current = null;
    lastFetchedAqiCoordsRef.current = null;
    lastFetchedAqiAtMsRef.current = null;
    lastNoStationAtMsRef.current = null;
    setSession(null);
    setPatient(null);
    setCurrentAqi(null);
    setDetectedLocation(null);
    setLocationError(null);
    setAqiError(null);
  }, []);

  const value = useMemo<AppContextValue>(
    () => ({
      isReady,
      isFirebaseLive: isFirebaseConfigured(),
      session,
      patient,
      locationPermission,
      locationMode,
      detectedLocation,
      manualLocation,
      currentAqi,
      loadingLocation,
      loadingAqi,
      locationError,
      aqiError,
      locationCheckIntervalMs,
      recheckPermissionAndServices,
      requestForegroundLocation,
      verifyLocationBeforeAuth,
      syncLocationAndAqi,
      selectManualLocation,
      switchToDetectedLocation,
      setSessionAndPatient,
      refreshPatient,
      submitOnboarding,
      updateProfile,
      updateCaretakers,
      updateMedications,
      updateCaretakerName,
      signOut,
    }),
    [
      isReady,
      session,
      patient,
      locationPermission,
      locationMode,
      detectedLocation,
      manualLocation,
      currentAqi,
      loadingLocation,
      loadingAqi,
      locationError,
      aqiError,
      locationCheckIntervalMs,
      recheckPermissionAndServices,
      requestForegroundLocation,
      verifyLocationBeforeAuth,
      syncLocationAndAqi,
      selectManualLocation,
      switchToDetectedLocation,
      setSessionAndPatient,
      refreshPatient,
      submitOnboarding,
      updateProfile,
      updateCaretakers,
      updateMedications,
      updateCaretakerName,
      signOut,
    ],
  );

  return <AppContext.Provider value={value}>{children}</AppContext.Provider>;
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext);
  if (!ctx) {
    throw new Error('useApp must be used inside AppProvider');
  }
  return ctx;
}

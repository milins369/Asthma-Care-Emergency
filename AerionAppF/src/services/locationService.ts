import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  Linking,
  NativeModules,
  PermissionsAndroid,
  Platform,
  TurboModuleRegistry,
} from 'react-native';
import type {
  GeoCoordinates,
  LocationData,
  LocationPermissionStatus,
} from '../types/models';
import {
  getCanonicalCountryName,
  resolveStateNameInCountry,
} from '../data/locations';
import {normalizeLocationIdentifiers} from '../utils/locationMatch';

type GeolocationClient =
  typeof import('@react-native-community/geolocation').default;

const STORAGE_PROMPTED_ONCE_KEY = '@aerion/location_prompted_once_v1';
const STORAGE_IOS_GRANTED_KEY = '@aerion/ios_location_granted_v1';

const BIGDATACLOUD_REVERSE_ENDPOINT =
  'https://api.bigdatacloud.net/data/reverse-geocode-client';
const NOMINATIM_REVERSE_ENDPOINT =
  'https://nominatim.openstreetmap.org/reverse';

const PERMISSION_CHECK_TIMEOUT_MS = 2500;
const PERMISSION_REQUEST_TIMEOUT_MS = 6500;
export const FOREGROUND_LOCATION_CHECK_INTERVAL_MS = 60 * 1000;

const GEO_POSITION_TIMEOUT_MS = 6000;
const GEO_MAX_AGE_MS = 25 * 1000;
const REVERSE_GEO_HTTP_TIMEOUT_MS = 10000;

export type LocationErrorCode =
  | 'permission-denied'
  | 'permission-blocked'
  | 'services-disabled'
  | 'timeout'
  | 'module-unlinked'
  | 'geocode-failed'
  | 'unavailable';

export class LocationServiceError extends Error {
  code: LocationErrorCode;

  constructor(code: LocationErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'LocationServiceError';
    Object.setPrototypeOf(this, LocationServiceError.prototype);
  }
}

export function isLocationServiceError(
  err: unknown,
): err is LocationServiceError {
  return (
    err instanceof LocationServiceError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as {name?: unknown}).name === 'LocationServiceError' &&
      typeof (err as {code?: unknown}).code === 'string')
  );
}

let geoConfigured = false;
let geolocationLoaded = false;
let cachedGeolocationClient: GeolocationClient | null = null;
let inFlightPermissionRequest: Promise<LocationPermissionStatus> | null = null;

export function isLocationPermissionPromptInFlight(): boolean {
  return inFlightPermissionRequest !== null;
}

/**
 * Checks whether native RNCGeolocation is linked into the running binary
 * so reloading JS without rebuilding native code never throws a global RedBox.
 */
export function isNativeGeolocationLinked(): boolean {
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return true;
  }
  try {
    const turboProxy = (globalThis as {__turboModuleProxy?: unknown})
      .__turboModuleProxy;
    if (turboProxy != null) {
      return Boolean(
        TurboModuleRegistry.get('RNCGeolocation') ??
          NativeModules?.RNCGeolocation,
      );
    }
    return Boolean(NativeModules?.RNCGeolocation);
  } catch {
    return false;
  }
}

function getGeolocationClient(): GeolocationClient | null {
  if (geolocationLoaded) {
    return cachedGeolocationClient;
  }
  if (!isNativeGeolocationLinked()) {
    return null;
  }
  geolocationLoaded = true;
  try {
    const mod = require('@react-native-community/geolocation');
    cachedGeolocationClient = (mod?.default ?? mod) as GeolocationClient;
    return cachedGeolocationClient;
  } catch {
    cachedGeolocationClient = null;
    return null;
  }
}

function ensureGeolocationConfigured(): GeolocationClient | null {
  const client = getGeolocationClient();
  if (!client) {
    return null;
  }
  if (!geoConfigured) {
    geoConfigured = true;
    try {
      // Permissions are explicitly requested by LocationPermissionGate before coordinates are fetched.
      // Setting skipPermissionRequests: true prevents GeolocationModule on Android from re-requesting
      // ACCESS_FINE_LOCATION on every getCurrentPosition call; PlayServices uses ACCESS_COARSE_LOCATION.
      client.setRNConfiguration({
        skipPermissionRequests: true,
        authorizationLevel: 'whenInUse',
        locationProvider: Platform.OS === 'android' ? 'playServices' : 'auto',
      });
    } catch {
      // Safe no-op in mocked environments
    }
  }
  return client;
}

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  fallbackValue: () => Promise<T> | T,
): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | null = null;
  try {
    return await Promise.race([
      promise,
      new Promise<T>(resolve => {
        timer = setTimeout(async () => {
          try {
            resolve(await fallbackValue());
          } catch {
            resolve('denied' as unknown as T);
          }
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer !== null) {
      clearTimeout(timer);
    }
  }
}

async function hasPromptedPermissionBefore(): Promise<boolean> {
  try {
    return (await AsyncStorage.getItem(STORAGE_PROMPTED_ONCE_KEY)) === '1';
  } catch {
    return false;
  }
}

async function markPromptedPermissionOnce(): Promise<void> {
  try {
    await AsyncStorage.setItem(STORAGE_PROMPTED_ONCE_KEY, '1');
  } catch {
    // Non-fatal UI flag
  }
}

/**
 * Reads the real Android OS Location ON/OFF switch directly via LocationManager.
 * Returns true if Location/GPS is enabled, false ONLY when OS switch is truly OFF.
 */
export async function isDeviceLocationEnabled(): Promise<boolean> {
  if (Platform.OS !== 'android') {
    return true;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return true;
  }
  try {
    const alarmMod = NativeModules?.AerionAlarm as
      | {isDeviceLocationEnabled?: () => Promise<boolean>}
      | undefined;
    if (alarmMod && typeof alarmMod.isDeviceLocationEnabled === 'function') {
      return await alarmMod.isDeviceLocationEnabled();
    }
  } catch {
    // Do not falsely block user if native probe throws
  }
  return true;
}

/**
 * Silently checks device Location state WITHOUT harassing the user:
 * - If OS Location switch is ON -> returns 'granted' (allows straight into app).
 * - Only returns 'services-disabled' when OS Location switch is genuinely OFF.
 */
export async function checkForegroundLocationPermission(): Promise<LocationPermissionStatus> {
  if (Platform.OS === 'android') {
    const checkPromise = (async (): Promise<LocationPermissionStatus> => {
      try {
        const osLocationOn = await isDeviceLocationEnabled();
        if (!osLocationOn) {
          return 'services-disabled';
        }
        const coarseGranted = await PermissionsAndroid.check(
          PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
        );
        if (coarseGranted) {
          return 'granted';
        }
        // OS Location is ON, but runtime permission not granted yet — request cleanly once
        const promptedBefore = await hasPromptedPermissionBefore();
        if (!promptedBefore) {
          return 'needs-explanation';
        }
        return 'denied';
      } catch {
        return 'granted';
      }
    })();

    return withTimeout(
      checkPromise,
      PERMISSION_CHECK_TIMEOUT_MS,
      () => 'granted',
    );
  }

  // iOS: check stored consent state silently without triggering OS dialog prematurely
  const promptedBefore = await hasPromptedPermissionBefore();
  if (!promptedBefore) {
    return 'needs-explanation';
  }
  try {
    const iosGranted =
      (await AsyncStorage.getItem(STORAGE_IOS_GRANTED_KEY)) === '1';
    return iosGranted ? 'granted' : 'denied';
  } catch {
    return 'denied';
  }
}

/**
 * Explicitly requests minimum foreground approximate location permission
 * after showing the user explanation. Never loops or auto-re-prompts.
 */
export async function requestForegroundLocationPermission(): Promise<LocationPermissionStatus> {
  if (inFlightPermissionRequest) {
    return inFlightPermissionRequest;
  }

  const runRequest = async (): Promise<LocationPermissionStatus> => {
    await markPromptedPermissionOnce();

    if (Platform.OS === 'android') {
      const requestPromise = (async (): Promise<LocationPermissionStatus> => {
        try {
          const already = await PermissionsAndroid.check(
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
          );
          if (already) {
            return 'granted';
          }

          const result = await PermissionsAndroid.request(
            PermissionsAndroid.PERMISSIONS.ACCESS_COARSE_LOCATION,
            {
              title: 'Approximate Location for Local AQI',
              message:
                'Aerion uses your approximate foreground location while open to identify your country, state or region, and city for local Air Quality Index alerts.',
              buttonPositive: 'Allow',
              buttonNegative: 'Deny',
              buttonNeutral: 'Not Now',
            },
          );

          if (result === PermissionsAndroid.RESULTS.GRANTED) {
            return 'granted';
          }
          if (result === PermissionsAndroid.RESULTS.NEVER_ASK_AGAIN) {
            return 'blocked';
          }
          return 'denied';
        } catch {
          return 'denied';
        }
      })();

      return withTimeout(requestPromise, PERMISSION_REQUEST_TIMEOUT_MS, () =>
        checkForegroundLocationPermission(),
      );
    }

    const client = ensureGeolocationConfigured();
    if (!client) {
      return 'unavailable';
    }

    const iosRequest = new Promise<LocationPermissionStatus>(resolve => {
      try {
        client.requestAuthorization(
          () => {
            AsyncStorage.setItem(STORAGE_IOS_GRANTED_KEY, '1').catch(() => {});
            resolve('granted');
          },
          err => {
            AsyncStorage.setItem(STORAGE_IOS_GRANTED_KEY, '0').catch(() => {});
            if (err && err.code === 1) {
              resolve('blocked');
            } else {
              resolve('denied');
            }
          },
        );
      } catch {
        resolve('denied');
      }
    });

    return withTimeout(
      iosRequest,
      PERMISSION_REQUEST_TIMEOUT_MS,
      () => 'denied',
    );
  };

  const tracked = runRequest().finally(() => {
    if (inFlightPermissionRequest === tracked) {
      inFlightPermissionRequest = null;
    }
  });
  inFlightPermissionRequest = tracked;
  return tracked;
}

function requestSinglePosition(
  client: GeolocationClient,
  options: {
    enableHighAccuracy: boolean;
    timeout: number;
    maximumAge: number;
  },
): Promise<GeoCoordinates> {
  return new Promise<GeoCoordinates>((resolve, reject) => {
    let settled = false;
    const safetyTimer = setTimeout(() => {
      if (settled) {
        return;
      }
      settled = true;
      reject(
        new LocationServiceError(
          'timeout',
          'Timed out waiting for device location fix.',
        ),
      );
    }, options.timeout + 1000);

    const finishResolve = (coords: GeoCoordinates) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(safetyTimer);
      resolve(coords);
    };

    const finishReject = (err: LocationServiceError) => {
      if (settled) {
        return;
      }
      settled = true;
      clearTimeout(safetyTimer);
      reject(err);
    };

    try {
      client.getCurrentPosition(
        pos => {
          const lat = pos?.coords?.latitude;
          const lon = pos?.coords?.longitude;
          if (
            typeof lat !== 'number' ||
            typeof lon !== 'number' ||
            !Number.isFinite(lat) ||
            !Number.isFinite(lon)
          ) {
            finishReject(
              new LocationServiceError(
                'unavailable',
                'Device returned invalid coordinates.',
              ),
            );
            return;
          }
          finishResolve({
            latitude: lat,
            longitude: lon,
            accuracyMeters:
              typeof pos.coords.accuracy === 'number'
                ? pos.coords.accuracy
                : undefined,
            isApproximate: true,
          });
        },
        err => {
          const msg = (err?.message || '').toLowerCase();
          if (err?.code === 1) {
            finishReject(
              new LocationServiceError(
                'permission-denied',
                'Foreground location permission is denied. Enable it in device settings.',
              ),
            );
            return;
          }
          if (
            err?.code === 2 ||
            msg.includes('location provider') ||
            msg.includes('services disabled') ||
            msg.includes('location services') ||
            msg.includes('no location provider') ||
            msg.includes('gps')
          ) {
            finishReject(
              new LocationServiceError(
                'services-disabled',
                'Device Location Services appear to be turned off.',
              ),
            );
            return;
          }
          if (
            err?.code === 3 ||
            msg.includes('timeout') ||
            msg.includes('timed out')
          ) {
            finishReject(
              new LocationServiceError(
                'timeout',
                'Timed out waiting for device location fix.',
              ),
            );
            return;
          }
          finishReject(
            new LocationServiceError(
              'unavailable',
              'Unable to determine device location right now.',
            ),
          );
        },
        options,
      );
    } catch {
      finishReject(
        new LocationServiceError(
          'unavailable',
          'Unable to determine device location right now.',
        ),
      );
    }
  });
}

/**
 * Retrieves device coarse coordinates using foreground location only.
 * Tries low-power coarse mode first; on Android, falls back to Play Services active request
 * (still capped to approximate accuracy because only ACCESS_COARSE_LOCATION is declared)
 * when network provider is disabled on emulators/devices.
 */
export async function getApproximateCoordinatesFromIp(): Promise<GeoCoordinates | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4500);
  try {
    const res = await fetch('https://get.geojs.io/v1/ip/geo.json', {
      method: 'GET',
      headers: {Accept: 'application/json'},
      signal: controller.signal,
    });
    if (!res.ok) {
      return null;
    }
    const data = (await res.json()) as {
      latitude?: string | number;
      longitude?: string | number;
    };
    const lat = Number(data?.latitude);
    const lon = Number(data?.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return null;
    }
    return {
      latitude: lat,
      longitude: lon,
      accuracyMeters: 5000,
      isApproximate: true,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

export async function getDeviceCoordinates(
  options: {maximumAgeMs?: number} = {},
): Promise<GeoCoordinates> {
  const client = ensureGeolocationConfigured();
  if (!client) {
    throw new LocationServiceError(
      'module-unlinked',
      'Location services module is not linked in this binary. Please rebuild the native app.',
    );
  }

  const maxAge =
    typeof options.maximumAgeMs === 'number' &&
    Number.isFinite(options.maximumAgeMs) &&
    options.maximumAgeMs >= 0
      ? Math.max(options.maximumAgeMs, 10 * 60 * 1000)
      : Math.max(GEO_MAX_AGE_MS, 10 * 60 * 1000);

  try {
    return await requestSinglePosition(client, {
      enableHighAccuracy: false,
      timeout: GEO_POSITION_TIMEOUT_MS,
      maximumAge: maxAge,
    });
  } catch (err) {
    if (
      Platform.OS === 'android' &&
      isLocationServiceError(err) &&
      (err.code === 'timeout' || err.code === 'unavailable')
    ) {
      // Fallback 1: native Android LocationManager (network/cell/passive provider works well indoors)
      try {
        client.setRNConfiguration({
          skipPermissionRequests: true,
          authorizationLevel: 'whenInUse',
          locationProvider: 'android',
        });
        return await requestSinglePosition(client, {
          enableHighAccuracy: false,
          timeout: GEO_POSITION_TIMEOUT_MS,
          maximumAge: Math.max(maxAge, 30 * 60 * 1000),
        });
      } catch {
        // Continue to high-accuracy / Play Services fallback
      }
      // Fallback 2: Play Services active request (capped to approximate by manifest)
      try {
        client.setRNConfiguration({
          skipPermissionRequests: true,
          authorizationLevel: 'whenInUse',
          locationProvider: 'playServices',
        });
        return await requestSinglePosition(client, {
          enableHighAccuracy: true,
          timeout: GEO_POSITION_TIMEOUT_MS + 2000,
          maximumAge: Math.max(maxAge, 30 * 60 * 1000),
        });
      } catch (fallbackErr) {
        if (
          isLocationServiceError(fallbackErr) &&
          (fallbackErr.code === 'services-disabled' ||
            fallbackErr.code === 'permission-denied')
        ) {
          throw fallbackErr;
        }
        throw err;
      }
    }
    throw err;
  }
}

interface BigDataCloudResponse {
  countryName?: string;
  countryCode?: string;
  principalSubdivision?: string;
  principalSubdivisionCode?: string;
  city?: string;
  locality?: string;
  localityInfo?: {
    administrative?: Array<{name?: string; order?: number}>;
  };
}

interface NominatimResponse {
  place_id?: number;
  address?: {
    suburb?: string;
    neighbourhood?: string;
    city_district?: string;
    city?: string;
    town?: string;
    village?: string;
    municipality?: string;
    county?: string;
    state_district?: string;
    state?: string;
    country?: string;
    country_code?: string;
    'ISO3166-2-lvl4'?: string;
  };
}

function cleanAdminPlaceToken(raw: string): string {
  return raw
    .replace(
      /\b(district|taluka|tehsil|subdistrict|county|municipality|municipal corporation|metropolitan region)\b/gi,
      ' ',
    )
    .replace(/\s+/g, ' ')
    .trim();
}

function extractParentCityFromAdminList(
  adminList: Array<{name?: string; order?: number}> | undefined,
  state: string,
  country: string,
  city: string,
): string | undefined {
  if (!Array.isArray(adminList) || adminList.length === 0) {
    return undefined;
  }
  const stateLower = state.trim().toLowerCase();
  const countryLower = country.trim().toLowerCase();
  const cityLower = cleanAdminPlaceToken(city).toLowerCase();

  // Prefer explicit district/county entries first (e.g. "Mehsana district" -> "Mehsana", "Ahmedabad district" -> "Ahmedabad")
  for (let i = adminList.length - 1; i >= 0; i--) {
    const raw = adminList[i]?.name?.trim() || '';
    if (!raw || !/\b(district|county|municipality|metropolitan)\b/i.test(raw)) {
      continue;
    }
    const cleaned = cleanAdminPlaceToken(raw);
    const cleanedLower = cleaned.toLowerCase();
    if (
      cleaned &&
      cleanedLower !== stateLower &&
      cleanedLower !== countryLower
    ) {
      return cleaned;
    }
  }

  for (let i = adminList.length - 1; i >= 0; i--) {
    const raw = adminList[i]?.name?.trim() || '';
    const cleaned = cleanAdminPlaceToken(raw);
    const cleanedLower = cleaned.toLowerCase();
    if (
      cleaned &&
      cleanedLower !== stateLower &&
      cleanedLower !== countryLower &&
      cleanedLower !== cityLower
    ) {
      return cleaned;
    }
  }

  return undefined;
}

async function fetchHttpsJsonWithTimeout<T>(
  url: string,
  extraHeaders?: Record<string, string>,
): Promise<T> {
  if (!url.startsWith('https://')) {
    throw new LocationServiceError('unavailable', 'Insecure endpoint blocked.');
  }
  const controller = new AbortController();
  const timer = setTimeout(
    () => controller.abort(),
    REVERSE_GEO_HTTP_TIMEOUT_MS,
  );
  try {
    const response = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {Accept: 'application/json', ...extraHeaders},
    });
    if (!response.ok) {
      throw new LocationServiceError(
        'geocode-failed',
        `Geocoding error (${response.status}).`,
      );
    }
    return (await response.json()) as T;
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Resolves explicit GPS coordinates to Country, State/Region, and City
 * with stable ISO country/region codes and place identifiers over HTTPS.
 */
export async function reverseGeocodeCoordinates(
  coords: GeoCoordinates,
): Promise<LocationData> {
  if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    throw new LocationServiceError(
      'geocode-failed',
      'Invalid device coordinates.',
    );
  }

  const latParam = encodeURIComponent(
    String(Number(coords.latitude.toFixed(4))),
  );
  const lonParam = encodeURIComponent(
    String(Number(coords.longitude.toFixed(4))),
  );

  try {
    const bdcUrl = `${BIGDATACLOUD_REVERSE_ENDPOINT}?latitude=${latParam}&longitude=${lonParam}&localityLanguage=en`;
    const bdc = await fetchHttpsJsonWithTimeout<BigDataCloudResponse>(bdcUrl);

    const rawCountry = bdc.countryName?.trim() || '';
    const countryCode = bdc.countryCode?.trim().toUpperCase() || undefined;
    const country = getCanonicalCountryName(rawCountry, countryCode);
    const rawState = bdc.principalSubdivision?.trim() || '';
    const state = resolveStateNameInCountry(country, rawState);
    const regionCode =
      bdc.principalSubdivisionCode?.trim().toUpperCase() || undefined;
    const adminCity =
      bdc.localityInfo?.administrative
        ?.slice()
        .reverse()
        .find(item => item.name && item.name !== state && item.name !== country)
        ?.name?.trim() || '';
    const rawLocality = cleanAdminPlaceToken(bdc.locality?.trim() || '');
    const city = (bdc.city?.trim() || rawLocality || adminCity || state).trim();
    const localArea =
      rawLocality && rawLocality.toLowerCase() !== city.toLowerCase()
        ? rawLocality
        : cleanAdminPlaceToken(city);
    const parentCity = extractParentCityFromAdminList(
      bdc.localityInfo?.administrative,
      state,
      country,
      city,
    );

    if (country && city) {
      const normalized = normalizeLocationIdentifiers({
        country,
        state: state || city,
        city,
        countryCode,
        regionCode,
      });
      return {
        ...normalized,
        ...(localArea ? {localArea} : {}),
        ...(parentCity ? {parentCity} : {}),
      };
    }
  } catch {
    // Fall back to OpenStreetMap Nominatim over HTTPS
  }

  try {
    const osmUrl = `${NOMINATIM_REVERSE_ENDPOINT}?format=jsonv2&lat=${latParam}&lon=${lonParam}&zoom=14&addressdetails=1`;
    const osm = await fetchHttpsJsonWithTimeout<NominatimResponse>(osmUrl, {
      'User-Agent': 'AerionMobileApp/1.0',
    });
    const addr = osm.address;

    const rawCountry = addr?.country?.trim() || '';
    const countryCode = addr?.country_code?.trim().toUpperCase() || undefined;
    const country = getCanonicalCountryName(rawCountry, countryCode);
    const rawState = addr?.state?.trim() || addr?.state_district?.trim() || '';
    const state = resolveStateNameInCountry(country, rawState);
    const regionCode =
      addr?.['ISO3166-2-lvl4']?.trim().toUpperCase() || undefined;
    const fineArea = cleanAdminPlaceToken(
      addr?.suburb?.trim() ||
        addr?.neighbourhood?.trim() ||
        addr?.village?.trim() ||
        addr?.town?.trim() ||
        '',
    );
    const city = (
      addr?.city?.trim() ||
      addr?.town?.trim() ||
      addr?.village?.trim() ||
      addr?.municipality?.trim() ||
      cleanAdminPlaceToken(addr?.county?.trim() || '') ||
      cleanAdminPlaceToken(addr?.state_district?.trim() || '') ||
      state
    ).trim();
    const parentCity =
      cleanAdminPlaceToken(
        addr?.city?.trim() || addr?.state_district?.trim() || '',
      ) || undefined;
    const placeId =
      typeof osm.place_id === 'number' ? `osm:${osm.place_id}` : undefined;

    if (country && city) {
      const normalized = normalizeLocationIdentifiers({
        country,
        state: state || city,
        city,
        countryCode,
        regionCode,
        placeId,
      });
      return {
        ...normalized,
        ...(fineArea || cleanAdminPlaceToken(city)
          ? {localArea: fineArea || cleanAdminPlaceToken(city)}
          : {}),
        ...(parentCity && parentCity.toLowerCase() !== state.toLowerCase()
          ? {parentCity}
          : {}),
      };
    }
  } catch {
    // Propagate clean failure below without fabricating a fake city
  }

  throw new LocationServiceError(
    'geocode-failed',
    'Could not resolve your city from current GPS coordinates.',
  );
}

/**
 * Opens Android device Location Services settings or App Settings safely.
 */
export async function openDeviceLocationSettings(): Promise<void> {
  if (Platform.OS === 'android') {
    try {
      await Linking.sendIntent('android.settings.LOCATION_SOURCE_SETTINGS');
      return;
    } catch {
      // Fall back to app settings below
    }
  }
  await Linking.openSettings().catch(() => {});
}

export async function openAppPermissionSettings(): Promise<void> {
  await Linking.openSettings().catch(() => {});
}

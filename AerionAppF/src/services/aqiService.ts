import {AQI_PROXY_CONFIG, isAqiProxyConfigured} from '../config/aqiProxyConfig';
import {
  getCanonicalCountryName,
  getCountryCode,
  getLocationCoordinates,
  getStatesForCountry,
} from '../data/locations';
import type {
  AqiAttribution,
  AqiForecastDay,
  AqiFreshnessStatus,
  AqiMatchScope,
  AqiReading,
  GeoCoordinates,
  LocationData,
} from '../types/models';
import {getAqiAdvisory} from '../utils/aqi';
import {normalizeLocationIdentifiers} from '../utils/locationMatch';

// Configurable same-location AQI auto-refresh interval (currently 1 hour; adjust anytime).
export const AQI_REFRESH_INTERVAL_MS = 1 * 60 * 60 * 1000;
// Upstream station observations older than 5 hours are marked Delayed (Not Live) in the UI.
export const AQI_STATION_STALE_AGE_MS = 5 * 60 * 60 * 1000;
const REQUEST_TIMEOUT_MS = 10_000;
const OPEN_METEO_GEOCODE_ENDPOINT =
  'https://geocoding-api.open-meteo.com/v1/search';

export type AqiErrorCode =
  | 'proxy-unconfigured'
  | 'no-station'
  | 'rate-limit'
  | 'offline'
  | 'timeout'
  | 'server';

export class AqiServiceError extends Error {
  code: AqiErrorCode;

  constructor(code: AqiErrorCode, message: string) {
    super(message);
    this.code = code;
    this.name = 'AqiServiceError';
    Object.setPrototypeOf(this, AqiServiceError.prototype);
  }
}

export function isAqiServiceError(err: unknown): err is AqiServiceError {
  return (
    err instanceof AqiServiceError ||
    (typeof err === 'object' &&
      err !== null &&
      (err as {name?: unknown}).name === 'AqiServiceError' &&
      typeof (err as {code?: unknown}).code === 'string')
  );
}

interface WaqiProxyResponse {
  status?: string;
  aqi?: number;
  dominantPollutant?: string;
  pm25?: number;
  pm10?: number;
  o3?: number;
  no2?: number;
  so2?: number;
  temperatureC?: number;
  humidityPct?: number;
  forecast?: AqiForecastDay[];
  stationId?: string;
  stationName?: string;
  stationUrl?: string;
  matchScope?: AqiMatchScope;
  matchedDistrict?: string;
  nearestAreaDistanceKm?: number;
  stationObservedAtIso?: string;
  stationObservedAtText?: string;
  stationObservedUnixSec?: number;
  attributions?: AqiAttribution[];
  error?: string;
}

export interface AqiStationOption {
  stationId: string;
  name: string;
  rawName?: string;
  cityGroup?: string;
  aqi: number | null;
  lat?: number;
  lon?: number;
}

export interface StateStationsResult {
  stations: AqiStationOption[];
  cities: string[];
  nearbyFallback: boolean;
}

const STATE_STATIONS_CACHE_TTL_MS = 15 * 60 * 1000;
const stateStationsCache = new Map<
  string,
  {expiresAt: number; result: StateStationsResult}
>();

const GENERIC_COUNTRY_TAILS = new Set([
  'india',
  'united states',
  'united states of america',
  'usa',
  'united kingdom',
  'uk',
  'great britain',
  'canada',
  'united arab emirates',
  'uae',
  'singapore',
]);

export function formatAreaLabelFromStation(
  stationName: string | undefined,
  country?: string,
  state?: string,
): string {
  if (!stationName || !stationName.trim()) {
    return '';
  }
  const cleanCountry = (country || '').trim().toLowerCase();
  const cleanState = (state || '').trim().toLowerCase();
  const parts = stationName
    .split(/[,;]+/)
    .map(p => p.trim())
    .filter(Boolean);
  if (parts.length === 0) {
    return '';
  }
  const trimmed = [...parts];
  while (trimmed.length > 1) {
    const tail = trimmed[trimmed.length - 1].toLowerCase();
    const matchesCountry =
      (cleanCountry && tail === cleanCountry) ||
      GENERIC_COUNTRY_TAILS.has(tail);
    const matchesState = cleanState && tail === cleanState;
    if (matchesCountry || matchesState) {
      trimmed.pop();
    } else {
      break;
    }
  }
  return trimmed.join(', ');
}

/**
 * Builds an encoded query string without URLSearchParams, whose `.set()` method
 * is unimplemented in React Native's Hermes URL runtime.
 */
function buildQueryString(
  params: Record<string, string | number | undefined | null>,
): string {
  return Object.entries(params)
    .filter(
      ([, value]) =>
        value !== undefined && value !== null && String(value) !== '',
    )
    .map(
      ([key, value]) =>
        `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`,
    )
    .join('&');
}

interface GeoSearchResult {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
  admin2?: string;
}

function normalizeDistrictLabel(raw?: string): string {
  if (!raw || !raw.trim()) {
    return '';
  }
  const plain = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(district|county|taluka|tehsil|subdistrict|division)\b/gi, '')
    .replace(/\s+/g, ' ')
    .trim();
  const displayAliases: Record<string, string> = {
    ahmadabad: 'Ahmedabad',
    mahesana: 'Mehsana',
    bengaluru: 'Bangalore',
    vadodara: 'Vadodara',
  };
  return displayAliases[plain.toLowerCase()] ?? plain;
}

async function fetchHttpsJson(url: string): Promise<Response> {
  if (!url.startsWith('https://')) {
    throw new AqiServiceError('server', 'Only HTTPS endpoints are permitted.');
  }
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
  try {
    return await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: {Accept: 'application/json', 'User-Agent': 'AerionApp/1.0'},
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new AqiServiceError(
        'timeout',
        'AQI server timed out. Please try again.',
      );
    }
    throw new AqiServiceError(
      'offline',
      'Unable to connect for live AQI. Check your internet connection.',
    );
  } finally {
    clearTimeout(timer);
  }
}

export function isStationObservationStale(
  observedUnixSec?: number,
  nowMs: number = Date.now(),
): boolean {
  if (
    typeof observedUnixSec !== 'number' ||
    !Number.isFinite(observedUnixSec)
  ) {
    return false;
  }
  const ageMs = nowMs - observedUnixSec * 1000;
  return ageMs > AQI_STATION_STALE_AGE_MS;
}

/**
 * Returns true when an existing server AQI reading was fetched within `refreshIntervalMs`
 * (default 4 hours) so same-location checks reuse it without extra WAQI API calls.
 */
export function isWithinAqiRefreshWindow(
  reading: AqiReading | null,
  refreshIntervalMs: number = AQI_REFRESH_INTERVAL_MS,
  nowMs: number = Date.now(),
): boolean {
  if (!reading || reading.freshness === 'unavailable') {
    return false;
  }
  const fetchedMs = Date.parse(reading.updatedAt);
  if (!Number.isFinite(fetchedMs)) {
    return false;
  }
  return nowMs - fetchedMs < refreshIntervalMs;
}

/**
 * Evaluates whether an existing AQI reading is still fresh (both by local fetch time
 * and upstream station observation time). Never marks old readings as live.
 */
export function isAqiReadingFresh(
  reading: AqiReading | null,
  maxAgeMs: number = AQI_REFRESH_INTERVAL_MS,
  nowMs: number = Date.now(),
): boolean {
  if (!reading || reading.source !== 'live' || reading.freshness !== 'live') {
    return false;
  }
  const fetchedMs = Date.parse(reading.updatedAt);
  if (!Number.isFinite(fetchedMs) || nowMs - fetchedMs > maxAgeMs) {
    return false;
  }
  if (isStationObservationStale(reading.observedUnixSec, nowMs)) {
    return false;
  }
  return true;
}

/**
 * Returns a copy marked stale if an existing live reading has aged past freshness bounds.
 * Ensures old data is never misleadingly labeled as live.
 */
export function evaluateReadingFreshness(
  reading: AqiReading | null,
  nowMs: number = Date.now(),
): AqiReading | null {
  if (!reading) {
    return null;
  }
  if (
    reading.source === 'live' &&
    !isAqiReadingFresh(reading, AQI_REFRESH_INTERVAL_MS, nowMs)
  ) {
    return {
      ...reading,
      source: 'fallback',
      freshness: 'stale',
    };
  }
  return reading;
}

function buildAttributions(raw?: AqiAttribution[]): AqiAttribution[] {
  const cleaned = Array.isArray(raw)
    ? raw.filter(
        item => item && typeof item.name === 'string' && item.name.trim(),
      )
    : [];
  const hasWaqi = cleaned.some(a =>
    a.name.toLowerCase().includes('world air quality index'),
  );
  if (!hasWaqi) {
    cleaned.push({
      name: 'World Air Quality Index Project',
      url: 'https://waqi.info/',
    });
  }
  return cleaned;
}

function enrichLocationCountryCodes(location: LocationData): LocationData {
  const canonicalCountry = getCanonicalCountryName(
    location.country,
    location.countryCode,
  );
  const countryCode =
    location.countryCode?.trim().toUpperCase() ||
    getCountryCode(canonicalCountry) ||
    undefined;
  return {
    ...location,
    country: canonicalCountry || location.country,
    ...(countryCode ? {countryCode} : {}),
  };
}

function buildMatchScopeNotice({
  matchScope,
  location,
  matchedDistrict,
  stationName,
  distanceKm,
}: {
  matchScope?: AqiMatchScope;
  location: LocationData;
  matchedDistrict?: string;
  stationName?: string;
  distanceKm?: number;
}): string | undefined {
  if (!matchScope || matchScope === 'exact') {
    return undefined;
  }

  const areaLabel =
    location.localArea?.trim() || location.city?.trim() || 'your area';
  const districtLabel =
    matchedDistrict?.trim() || location.parentCity?.trim() || '';

  if (matchScope === 'district') {
    const resolvedDistrict =
      districtLabel || location.city?.trim() || 'your district';
    return `AQI for ${areaLabel} is unavailable. Showing air quality from your city/district (${resolvedDistrict}).`;
  }

  const cleanStation =
    formatAreaLabelFromStation(stationName, location.country, location.state) ||
    stationName?.trim() ||
    'nearest monitoring station';
  const distText =
    typeof distanceKm === 'number' &&
    Number.isFinite(distanceKm) &&
    distanceKm > 0
      ? ` (${distanceKm} km away)`
      : '';
  const scopeTarget =
    districtLabel && districtLabel.toLowerCase() !== areaLabel.toLowerCase()
      ? `${areaLabel} and your district (${districtLabel})`
      : areaLabel;

  return `AQI is unavailable for ${scopeTarget}. Showing the nearest available AQI station: ${cleanStation}${distText}.`;
}

async function callProxyEndpoint(
  queryUrl: string,
  location: LocationData,
  options: {resolveNearestAreaLabel?: boolean} = {},
): Promise<AqiReading> {
  const response = await fetchHttpsJson(queryUrl);

  if (response.status === 429) {
    throw new AqiServiceError(
      'rate-limit',
      'AQI service rate limit reached. Please wait a few minutes before retrying.',
    );
  }
  if (response.status === 404) {
    throw new AqiServiceError(
      'no-station',
      'No nearby air quality monitoring station data is currently available.',
    );
  }
  if (response.status === 504) {
    throw new AqiServiceError(
      'timeout',
      'Upstream AQI monitoring service timed out.',
    );
  }
  if (!response.ok) {
    throw new AqiServiceError(
      'server',
      'Unable to fetch AQI data from the server proxy right now.',
    );
  }

  const data = (await response.json()) as WaqiProxyResponse;
  if (
    data.status !== 'ok' ||
    typeof data.aqi !== 'number' ||
    !Number.isFinite(data.aqi)
  ) {
    throw new AqiServiceError(
      'no-station',
      'No valid AQI reading returned for this location.',
    );
  }

  const enriched = enrichLocationCountryCodes(location);
  const normalizedLoc = normalizeLocationIdentifiers(enriched);
  const nearestAreaLabel = options.resolveNearestAreaLabel
    ? formatAreaLabelFromStation(
        data.stationName,
        normalizedLoc.country,
        normalizedLoc.state,
      )
    : '';
  const resolvedCity =
    nearestAreaLabel.length >= 2 ? nearestAreaLabel : normalizedLoc.city;

  const roundedAqi = Math.max(0, Math.round(data.aqi));
  const stale = isStationObservationStale(data.stationObservedUnixSec);
  const freshness: AqiFreshnessStatus = stale ? 'stale' : 'live';

  const validForecast = Array.isArray(data.forecast)
    ? data.forecast.filter(
        d =>
          d &&
          typeof d.day === 'string' &&
          typeof d.avg === 'number' &&
          Number.isFinite(d.avg),
      )
    : [];

  const resolvedStationId =
    data.stationId?.trim() || normalizedLoc.stationId?.trim() || undefined;
  const resolvedMatchScope: AqiMatchScope | undefined =
    data.matchScope ?? location.aqiMatchScope;
  const resolvedDistrict =
    data.matchedDistrict?.trim() || location.parentCity?.trim() || undefined;

  const baseLocWithStation: LocationData = {
    ...normalizedLoc,
    city: resolvedCity,
    ...(location.parentCity?.trim()
      ? {parentCity: location.parentCity.trim()}
      : {}),
    ...(location.localArea?.trim()
      ? {localArea: location.localArea.trim()}
      : {}),
    ...(resolvedStationId ? {stationId: resolvedStationId} : {}),
  };

  const sourceNotice =
    buildMatchScopeNotice({
      matchScope: data.matchScope,
      location: baseLocWithStation,
      matchedDistrict: resolvedDistrict,
      stationName: data.stationName,
      distanceKm: data.nearestAreaDistanceKm,
    }) ?? (data.matchScope ? undefined : location.aqiMatchNotice);

  const locWithStation: LocationData = {
    ...baseLocWithStation,
    ...(resolvedMatchScope ? {aqiMatchScope: resolvedMatchScope} : {}),
    ...(sourceNotice ? {aqiMatchNotice: sourceNotice} : {}),
  };

  return {
    aqi: roundedAqi,
    city: locWithStation.city,
    state: locWithStation.state,
    country: locWithStation.country,
    location: locWithStation,
    advisory: getAqiAdvisory(roundedAqi),
    source: freshness === 'live' ? 'live' : 'fallback',
    freshness,
    stationId: resolvedStationId,
    stationName: data.stationName?.trim() || undefined,
    stationUrl: data.stationUrl?.trim() || undefined,
    matchScope: resolvedMatchScope,
    matchedDistrict: resolvedDistrict,
    nearestAreaDistanceKm:
      typeof data.nearestAreaDistanceKm === 'number'
        ? data.nearestAreaDistanceKm
        : undefined,
    sourceNotice,
    observedAt:
      data.stationObservedAtIso?.trim() ||
      data.stationObservedAtText?.trim() ||
      undefined,
    observedUnixSec: data.stationObservedUnixSec,
    attributions: buildAttributions(data.attributions),
    updatedAt: new Date().toISOString(),
    dominantPollutant: data.dominantPollutant?.trim() || undefined,
    pm25: typeof data.pm25 === 'number' ? data.pm25 : undefined,
    pm10: typeof data.pm10 === 'number' ? data.pm10 : undefined,
    o3: typeof data.o3 === 'number' ? data.o3 : undefined,
    no2: typeof data.no2 === 'number' ? data.no2 : undefined,
    so2: typeof data.so2 === 'number' ? data.so2 : undefined,
    temperatureC:
      typeof data.temperatureC === 'number' ? data.temperatureC : undefined,
    humidityPct:
      typeof data.humidityPct === 'number' ? data.humidityPct : undefined,
    forecast: validForecast.length > 0 ? validForecast : undefined,
  };
}

/**
 * Fetches area-wise AQI monitoring stations for any country + state from the AQI server proxy.
 * Preserves multiple local areas inside a city (e.g. "Maninagar, Ahmedabad", "Chandkheda, Ahmedabad").
 */
export async function fetchStationsForState(
  country: string,
  state: string,
): Promise<StateStationsResult> {
  const canonicalCountry = getCanonicalCountryName(country);
  const cleanCountry = canonicalCountry.trim();
  const cleanState = state.trim();
  if (!cleanCountry || !isAqiProxyConfigured()) {
    return {stations: [], cities: [], nearbyFallback: false};
  }

  const countryCode = getCountryCode(cleanCountry) || '';
  const cacheKey = `${countryCode}|${cleanCountry.toLowerCase()}|${cleanState.toLowerCase()}`;
  const cached = stateStationsCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.result;
  }

  const base = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  const query = buildQueryString({
    country: cleanCountry,
    state: cleanState,
    countryCode: countryCode || undefined,
  });

  const response = await fetchHttpsJson(`${base}/stations?${query}`);
  if (!response.ok) {
    throw new AqiServiceError(
      'server',
      'Unable to load monitoring areas for this state.',
    );
  }

  const payload = (await response.json()) as {
    status?: string;
    nearbyFallback?: boolean;
    stations?: Array<{
      stationId?: string;
      name?: string;
      rawName?: string;
      cityGroup?: string;
      aqi?: number | null;
      lat?: number;
      lon?: number;
    }>;
    cities?: string[];
  };

  if (payload?.status !== 'ok') {
    return {stations: [], cities: [], nearbyFallback: false};
  }

  const nearbyFallback = Boolean(payload.nearbyFallback);
  const rawStations = Array.isArray(payload.stations) ? payload.stations : [];
  const rawCities = Array.isArray(payload.cities) ? payload.cities : [];
  const cleanStateLower = cleanState.toLowerCase();
  const otherStateNames = nearbyFallback
    ? new Set<string>()
    : new Set(
        getStatesForCountry(cleanCountry)
          .map(s => s.trim().toLowerCase())
          .filter(
            s => s && s !== cleanStateLower && s !== cleanCountry.toLowerCase(),
          ),
      );

  const seenNames = new Set<string>();
  const stations: AqiStationOption[] = [];

  for (const row of rawStations) {
    const stationId =
      typeof row?.stationId === 'string' ? row.stationId.trim() : '';
    const name = typeof row?.name === 'string' ? row.name.trim() : '';
    if (!stationId || !name) {
      continue;
    }

    if (otherStateNames.size > 0 && row?.rawName) {
      const tokens = row.rawName
        .split(/[,;]+/)
        .map(t => t.trim().toLowerCase())
        .filter(Boolean);
      const explicitTargetState = tokens.some(t => t === cleanStateLower);
      const matchesOtherState = tokens.some(t => otherStateNames.has(t));
      if (!explicitTargetState && matchesOtherState) {
        continue;
      }
    }

    const dedupeNameKey = name.toLowerCase();
    if (seenNames.has(dedupeNameKey)) {
      continue;
    }
    seenNames.add(dedupeNameKey);

    stations.push({
      stationId,
      name,
      rawName: typeof row.rawName === 'string' ? row.rawName : undefined,
      cityGroup: typeof row.cityGroup === 'string' ? row.cityGroup : undefined,
      aqi:
        typeof row.aqi === 'number' && Number.isFinite(row.aqi)
          ? Math.round(row.aqi)
          : null,
      lat: typeof row.lat === 'number' ? row.lat : undefined,
      lon: typeof row.lon === 'number' ? row.lon : undefined,
    });
  }

  const citiesSeen = new Set<string>();
  const cities: string[] = [];
  for (const rawCity of rawCities) {
    const clean = typeof rawCity === 'string' ? rawCity.trim() : '';
    if (!clean) {
      continue;
    }
    const key = clean.toLowerCase();
    if (!citiesSeen.has(key)) {
      citiesSeen.add(key);
      cities.push(clean);
    }
  }

  const result: StateStationsResult = {stations, cities, nearbyFallback};
  if (stations.length > 0 || cities.length > 0) {
    stateStationsCache.set(cacheKey, {
      expiresAt: Date.now() + STATE_STATIONS_CACHE_TTL_MS,
      result,
    });
  }
  return result;
}

/**
 * Fetches live AQI from the server-side WAQI proxy using explicit device GPS coordinates.
 * Resolves exact local area first, falling back ONLY to the parent city/district containing
 * that area (never picking a nearby sensor in a neighboring city/district).
 */
export async function fetchAqiForCoordinates(
  coords: GeoCoordinates,
  resolvedLocation: LocationData,
  options: {resolveNearestAreaLabel?: boolean} = {
    resolveNearestAreaLabel: false,
  },
): Promise<AqiReading> {
  if (!isAqiProxyConfigured()) {
    throw new AqiServiceError(
      'proxy-unconfigured',
      'Live air quality updates are temporarily unavailable. Please try again shortly.',
    );
  }

  if (!Number.isFinite(coords.latitude) || !Number.isFinite(coords.longitude)) {
    throw new AqiServiceError(
      'no-station',
      'Invalid coordinates for AQI lookup.',
    );
  }

  const enriched = enrichLocationCountryCodes(resolvedLocation);
  const base = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  const parentLower = enriched.parentCity?.trim().toLowerCase() || '';
  const areaCandidates = Array.from(
    new Set(
      [
        enriched.localArea,
        enriched.city && enriched.city.trim().toLowerCase() !== parentLower
          ? enriched.city
          : '',
      ]
        .map(v => v?.trim() || '')
        .filter(Boolean),
    ),
  );
  if (areaCandidates.length === 0 && enriched.city?.trim()) {
    areaCandidates.push(enriched.city.trim());
  }

  const query = buildQueryString({
    lat: Number(coords.latitude.toFixed(3)),
    lon: Number(coords.longitude.toFixed(3)),
    localArea: areaCandidates.length > 0 ? areaCandidates.join(',') : undefined,
    parentCity: enriched.parentCity?.trim() || undefined,
    country: enriched.country?.trim() || undefined,
    state: enriched.state?.trim() || undefined,
    countryCode: enriched.countryCode?.trim() || undefined,
  });

  const url = `${base}?${query}`;

  return callProxyEndpoint(url, enriched, {
    resolveNearestAreaLabel: options.resolveNearestAreaLabel ?? false,
  });
}

/**
 * Fetches AQI for a selected Country + State + City (Destination Checker or Caregiver view):
 * Checks selected area first, then district/parent city, then nearest station (unless strictOnly).
 */
export async function fetchAqiForLocation(
  location: LocationData,
  options: {allowParentCityFallback?: boolean; strictOnly?: boolean} = {},
): Promise<AqiReading> {
  const normalizedBase = normalizeLocationIdentifiers(
    enrichLocationCountryCodes(location),
  );
  const normalized: LocationData = {
    ...normalizedBase,
    ...(location.parentCity?.trim()
      ? {parentCity: location.parentCity.trim()}
      : {}),
    ...(location.localArea?.trim()
      ? {localArea: location.localArea.trim()}
      : {}),
    ...(location.aqiMatchScope ? {aqiMatchScope: location.aqiMatchScope} : {}),
    ...(location.aqiMatchNotice?.trim()
      ? {aqiMatchNotice: location.aqiMatchNotice.trim()}
      : {}),
  };
  const city = normalized.city.trim();

  if (!isAqiProxyConfigured()) {
    throw new AqiServiceError(
      'proxy-unconfigured',
      'Live AQI server proxy URL is not configured.',
    );
  }
  if (!city) {
    throw new AqiServiceError('no-station', 'Select a valid city first.');
  }

  const base = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  const stationId = location.stationId?.trim();
  const hasValidStationId = Boolean(stationId && /^\d{1,8}$/.test(stationId));
  if (hasValidStationId && options.strictOnly) {
    const stationUrl = `${base}?stationId=${encodeURIComponent(stationId!)}`;
    return callProxyEndpoint(stationUrl, normalized);
  }

  const geoCandidate = city.includes(',')
    ? city.split(',').pop()?.trim() || city
    : city;

  let matchedLat: number | null = null;
  let matchedLon: number | null = null;
  let geocodedDistrict = '';

  try {
    const strippedCandidate = geoCandidate
      .replace(/\([^)]*\)/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    const searchCandidates = Array.from(
      new Set(
        [city, geoCandidate, strippedCandidate].filter(c => c && c.length >= 2),
      ),
    );
    for (const candidateName of searchCandidates) {
      const geoUrl = `${OPEN_METEO_GEOCODE_ENDPOINT}?name=${encodeURIComponent(
        candidateName,
      )}&count=6&language=en&format=json`;
      const geoRes = await fetchHttpsJson(geoUrl);
      if (geoRes.ok) {
        const geoData = (await geoRes.json()) as {results?: GeoSearchResult[]};
        const results = geoData.results ?? [];
        const bestMatch =
          results.find(
            r =>
              ((normalized.countryCode &&
                r.country_code?.toUpperCase() === normalized.countryCode) ||
                (normalized.country &&
                  r.country?.toLowerCase() ===
                    normalized.country.toLowerCase())) &&
              (!normalized.state ||
                r.admin1
                  ?.toLowerCase()
                  .includes(normalized.state.toLowerCase())),
          ) ??
          results.find(
            r =>
              (normalized.countryCode &&
                r.country_code?.toUpperCase() === normalized.countryCode) ||
              (normalized.country &&
                r.country?.toLowerCase() === normalized.country.toLowerCase()),
          );

        if (bestMatch) {
          matchedLat = bestMatch.latitude;
          matchedLon = bestMatch.longitude;
          const cleanDistrict = normalizeDistrictLabel(bestMatch.admin2);
          if (
            cleanDistrict &&
            cleanDistrict.toLowerCase() !== geoCandidate.toLowerCase()
          ) {
            geocodedDistrict = cleanDistrict;
          }
          break;
        }
      }
    }
  } catch {
    // Continue lookup by offline coordinates or name even if geocoder is unavailable
  }

  if (matchedLat === null || matchedLon === null) {
    const offlineCoords = getLocationCoordinates(
      normalized.country,
      normalized.state,
      geoCandidate,
    );
    if (offlineCoords) {
      matchedLat = offlineCoords.latitude;
      matchedLon = offlineCoords.longitude;
    }
  }

  const allowFallbackHierarchy = !options.strictOnly;
  const resolvedParentCity =
    location.parentCity?.trim() ||
    (allowFallbackHierarchy ? geocodedDistrict : '');

  const query = buildQueryString({
    stationId: hasValidStationId ? stationId : undefined,
    city: geoCandidate,
    strictCity: '1',
    allowNearest: allowFallbackHierarchy ? '1' : undefined,
    state: normalized.state?.trim() || undefined,
    country: normalized.country?.trim() || undefined,
    countryCode: normalized.countryCode?.trim() || undefined,
    lat:
      matchedLat !== null && matchedLon !== null
        ? Number(matchedLat.toFixed(3))
        : undefined,
    lon:
      matchedLat !== null && matchedLon !== null
        ? Number(matchedLon.toFixed(3))
        : undefined,
    parentCity:
      (allowFallbackHierarchy || options.allowParentCityFallback) &&
      resolvedParentCity
        ? resolvedParentCity
        : undefined,
  });

  const enrichedForNotice: LocationData = resolvedParentCity
    ? {...normalized, parentCity: resolvedParentCity}
    : normalized;
  const cityUrl = `${base}?${query}`;
  return callProxyEndpoint(cityUrl, enrichedForNotice);
}

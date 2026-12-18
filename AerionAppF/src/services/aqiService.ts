import {
  AQI_PROXY_CONFIG,
  isAqiProxyConfigured,
} from '../config/aqiProxyConfig';
import type {
  AqiAttribution,
  AqiForecastDay,
  AqiFreshnessStatus,
  AqiReading,
  GeoCoordinates,
  LocationData,
} from '../types/models';
import {getAqiAdvisory} from '../utils/aqi';
import {normalizeLocationIdentifiers} from '../utils/locationMatch';

// Configurable same-location AQI auto-refresh interval (currently 4 hours; adjust anytime).
export const AQI_REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000;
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
  stationObservedAtIso?: string;
  stationObservedAtText?: string;
  stationObservedUnixSec?: number;
  attributions?: AqiAttribution[];
  error?: string;
}

interface GeoSearchResult {
  name: string;
  latitude: number;
  longitude: number;
  country?: string;
  country_code?: string;
  admin1?: string;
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
      headers: {Accept: 'application/json'},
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
  if (typeof observedUnixSec !== 'number' || !Number.isFinite(observedUnixSec)) {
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
    ? raw.filter(item => item && typeof item.name === 'string' && item.name.trim())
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

async function callProxyEndpoint(
  queryUrl: string,
  location: LocationData,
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

  const normalizedLoc = normalizeLocationIdentifiers(location);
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
  const locWithStation: LocationData = resolvedStationId
    ? {...normalizedLoc, stationId: resolvedStationId}
    : normalizedLoc;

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
 * Fetches live AQI from the server-side WAQI proxy using explicit device GPS coordinates.
 * Never persists WAQI data to disk or Firebase and never uses fixed Beijing/IP "here" fallbacks.
 */
export async function fetchAqiForCoordinates(
  coords: GeoCoordinates,
  resolvedLocation: LocationData,
): Promise<AqiReading> {
  if (!isAqiProxyConfigured()) {
    throw new AqiServiceError(
      'proxy-unconfigured',
      'Configure your deployed Firebase Cloud Function proxy URL to enable live WAQI readings.',
    );
  }

  if (
    !Number.isFinite(coords.latitude) ||
    !Number.isFinite(coords.longitude)
  ) {
    throw new AqiServiceError(
      'no-station',
      'Invalid coordinates for AQI lookup.',
    );
  }

  const base = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  const lat = encodeURIComponent(String(Number(coords.latitude.toFixed(3))));
  const lon = encodeURIComponent(String(Number(coords.longitude.toFixed(3))));
  const url = `${base}?lat=${lat}&lon=${lon}`;

  return callProxyEndpoint(url, resolvedLocation);
}

/**
 * Fetches AQI for a manually selected city (e.g. LocationSelector / Destination Checker).
 * Resolves city+region coordinates first when available so ambiguous city names hit the
 * matching WAQI station; falls back cleanly for offline/demo usage without labeling demo as live.
 */
export async function fetchAqiForLocation(
  location: LocationData,
): Promise<AqiReading> {
  const normalized = normalizeLocationIdentifiers(location);
  const city = normalized.city || 'Ahmedabad';

  if (!isAqiProxyConfigured()) {
    throw new AqiServiceError(
      'proxy-unconfigured',
      'Live AQI server proxy URL is not configured.',
    );
  }

  const base = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  const stationId = location.stationId?.trim();
  if (stationId && /^\d{1,8}$/.test(stationId)) {
    try {
      const stationUrl = `${base}?stationId=${encodeURIComponent(stationId)}`;
      return await callProxyEndpoint(stationUrl, normalized);
    } catch {
      // Fall back to city/country geocoding below if station ID is temporarily unavailable
    }
  }

  try {
    // Disambiguate city+state+country via geocoding before calling WAQI geo proxy
    const geoUrl = `${OPEN_METEO_GEOCODE_ENDPOINT}?name=${encodeURIComponent(
      city,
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
                r.country?.toLowerCase() === normalized.country.toLowerCase())) &&
            (!normalized.state ||
              r.admin1?.toLowerCase().includes(normalized.state.toLowerCase())),
        ) ??
        results.find(
          r =>
            (normalized.countryCode &&
              r.country_code?.toUpperCase() === normalized.countryCode) ||
            (normalized.country &&
              r.country?.toLowerCase() === normalized.country.toLowerCase()),
        );

      if (bestMatch) {
        return await fetchAqiForCoordinates(
          {latitude: bestMatch.latitude, longitude: bestMatch.longitude},
          normalized,
        );
      }
    }
  } catch {
    // Fall back to direct city parameter on proxy if geocoder is unavailable
  }

  const cityUrl = `${base}?city=${encodeURIComponent(city)}`;
  return callProxyEndpoint(cityUrl, normalized);
}

import type {LocationData} from '../types/models';

const COUNTRY_NAME_TO_CODE: Record<string, string> = {
  india: 'IN',
  'united states': 'US',
  usa: 'US',
  'united kingdom': 'GB',
  uk: 'GB',
  canada: 'CA',
  'united arab emirates': 'AE',
  uae: 'AE',
  singapore: 'SG',
};

const REGION_NAME_TO_CODE: Record<string, string> = {
  'IN:gujarat': 'IN-GJ',
  'IN:maharashtra': 'IN-MH',
  'IN:delhi': 'IN-DL',
  'IN:karnataka': 'IN-KA',
  'IN:tamilnadu': 'IN-TN',
  'IN:tamil nadu': 'IN-TN',
  'IN:telangana': 'IN-TG',
  'IN:rajasthan': 'IN-RJ',
  'IN:westbengal': 'IN-WB',
  'IN:west bengal': 'IN-WB',
  'US:california': 'US-CA',
  'US:new york': 'US-NY',
  'US:texas': 'US-TX',
  'US:washington': 'US-WA',
  'US:illinois': 'US-IL',
  'CA:ontario': 'CA-ON',
  'CA:british columbia': 'CA-BC',
  'AE:dubai': 'AE-DU',
  'AE:abu dhabi': 'AE-AZ',
  'SG:singapore': 'SG',
};

function normalizeToken(value?: string): string {
  return (value ?? '').trim().toLowerCase().replace(/\s+/g, ' ');
}

/**
 * Enriches a LocationData object with canonical ISO codes & a stable composite placeId
 * when available so city comparison never depends on an ambiguous bare city name.
 */
export function normalizeLocationIdentifiers(loc: LocationData): LocationData {
  const country = loc.country.trim();
  const state = loc.state.trim();
  const city = loc.city.trim();

  const resolvedCountryCode =
    loc.countryCode?.trim().toUpperCase() ||
    COUNTRY_NAME_TO_CODE[normalizeToken(country)] ||
    undefined;

  const resolvedRegionCode =
    loc.regionCode?.trim().toUpperCase() ||
    (resolvedCountryCode
      ? REGION_NAME_TO_CODE[`${resolvedCountryCode}:${normalizeToken(state)}`]
      : undefined) ||
    undefined;

  const placeId =
    loc.placeId?.trim() ||
    [
      resolvedCountryCode ?? normalizeToken(country),
      resolvedRegionCode ?? normalizeToken(state),
      normalizeToken(city),
    ].join('|');

  return {
    country,
    state,
    city,
    countryCode: resolvedCountryCode,
    regionCode: resolvedRegionCode,
    placeId,
  };
}

/**
 * Compares two locations using country code/name, state/region code/name,
 * and stable city/place identifier rather than ambiguous city name alone.
 */
export function areLocationsSameArea(
  first: LocationData | null | undefined,
  second: LocationData | null | undefined,
): boolean {
  if (!first || !second) {
    return false;
  }

  const a = normalizeLocationIdentifiers(first);
  const b = normalizeLocationIdentifiers(second);

  if (!a.city || !b.city) {
    return false;
  }

  // Country match: prefer ISO2 code when both sides carry it
  const sameCountry =
    a.countryCode && b.countryCode
      ? a.countryCode === b.countryCode
      : normalizeToken(a.country) === normalizeToken(b.country);

  if (!sameCountry) {
    return false;
  }

  // State/Region match: prefer ISO 3166-2 code when both sides carry it
  const sameRegion =
    a.regionCode && b.regionCode
      ? a.regionCode === b.regionCode
      : normalizeToken(a.state) === normalizeToken(b.state);

  if (!sameRegion) {
    return false;
  }

  // Provider-specific numeric placeId match if both carry explicit provider IDs (e.g. "osm:12345")
  if (
    a.placeId &&
    b.placeId &&
    !a.placeId.includes('|') &&
    !b.placeId.includes('|')
  ) {
    return a.placeId === b.placeId;
  }

  return normalizeToken(a.city) === normalizeToken(b.city);
}

export function formatLocationLabel(loc: LocationData): string {
  return [loc.city, loc.state, loc.country]
    .map(part => part.trim())
    .filter(Boolean)
    .join(', ');
}

export const COORDINATE_MATCH_THRESHOLD_METERS = 500;

export function calculateCoordinateDistanceMeters(
  first: {latitude: number; longitude: number},
  second: {latitude: number; longitude: number},
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(second.latitude - first.latitude);
  const dLon = toRad(second.longitude - first.longitude);
  const lat1 = toRad(first.latitude);
  const lat2 = toRad(second.latitude);

  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6_371_000 * c;
}

export function areCoordinatesAlmostSame(
  first: {latitude: number; longitude: number} | null | undefined,
  second: {latitude: number; longitude: number} | null | undefined,
  thresholdMeters: number = COORDINATE_MATCH_THRESHOLD_METERS,
): boolean {
  if (!first || !second) {
    return false;
  }
  if (
    !Number.isFinite(first.latitude) ||
    !Number.isFinite(first.longitude) ||
    !Number.isFinite(second.latitude) ||
    !Number.isFinite(second.longitude)
  ) {
    return false;
  }
  return (
    calculateCoordinateDistanceMeters(first, second) <=
    Math.max(0, thresholdMeters)
  );
}

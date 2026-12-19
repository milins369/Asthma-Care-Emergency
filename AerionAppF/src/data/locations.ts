import {City, Country, State, type IState} from 'country-state-city';

export interface LocationCatalog {
  [country: string]: {
    [state: string]: string[];
  };
}

/**
 * Compatibility fallback map; primary catalog is served offline via `country-state-city`.
 */
export const LOCATION_CATALOG: LocationCatalog = {
  India: {
    Gujarat: ['Ahmedabad', 'Surat', 'Vadodara', 'Rajkot'],
  },
};

const DISPLAY_COUNTRY_BY_ISO: Record<string, string> = {
  HK: 'Hong Kong',
  MO: 'Macau',
  PS: 'Palestine',
  VA: 'Vatican City',
};

const COUNTRY_ALIASES: Record<string, string> = {
  usa: 'US',
  'u s a': 'US',
  'united states': 'US',
  'united states of america': 'US',
  'united states of america the': 'US',
  uk: 'GB',
  'u k': 'GB',
  'great britain': 'GB',
  'united kingdom': 'GB',
  uae: 'AE',
  'u a e': 'AE',
  'united arab emirates': 'AE',
  india: 'IN',
  russia: 'RU',
  'russian federation': 'RU',
  'south korea': 'KR',
  'republic of korea': 'KR',
  'korea south': 'KR',
  'north korea': 'KP',
  "democratic people's republic of korea": 'KP',
  czechia: 'CZ',
  'czech republic': 'CZ',
  turkiye: 'TR',
  turkey: 'TR',
  'viet nam': 'VN',
  vietnam: 'VN',
  'hong kong s a r': 'HK',
  'hong kong sar': 'HK',
  'hong kong': 'HK',
  'macau s a r': 'MO',
  macao: 'MO',
  macau: 'MO',
  'palestinian territory': 'PS',
  'palestinian territory occupied': 'PS',
  'state of palestine': 'PS',
  palestine: 'PS',
  'vatican city state': 'VA',
  'vatican city': 'VA',
  'holy see': 'VA',
  'syrian arab republic': 'SY',
  'iran islamic republic of': 'IR',
  'venezuela bolivarian republic of': 'VE',
  'bolivia plurinational state of': 'BO',
  'tanzania united republic of': 'TZ',
  'moldova republic of': 'MD',
  'lao peoples democratic republic': 'LA',
  'brunei darussalam': 'BN',
  'cote divoire': 'CI',
  "cote d'ivoire": 'CI',
  'ivory coast': 'CI',
  eswatini: 'SZ',
  swaziland: 'SZ',
  'cabo verde': 'CV',
  'cape verde': 'CV',
  myanmar: 'MM',
  burma: 'MM',
};

function normalizeLookupKey(raw: string): string {
  return raw
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(/[.,']/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function cleanPlaceName(raw: string): string {
  return raw.replace(/[,]+$/g, '').replace(/\s+/g, ' ').trim();
}

let cachedCountryNames: string[] | null = null;
const isoByNormalizedName = new Map<string, string>();
const displayNameByIso = new Map<string, string>();
const statesCacheByIso = new Map<string, IState[]>();
const citiesCacheByKey = new Map<string, string[]>();

function ensureCountryIndex(): void {
  if (cachedCountryNames !== null) {
    return;
  }
  const all = Country.getAllCountries();
  const names: string[] = [];

  for (const country of all) {
    const iso = country.isoCode.trim().toUpperCase();
    const displayName =
      DISPLAY_COUNTRY_BY_ISO[iso] ?? cleanPlaceName(country.name);
    if (!iso || !displayName) {
      continue;
    }
    names.push(displayName);
    displayNameByIso.set(iso, displayName);
    isoByNormalizedName.set(normalizeLookupKey(displayName), iso);
    isoByNormalizedName.set(normalizeLookupKey(country.name), iso);
  }

  for (const [alias, iso] of Object.entries(COUNTRY_ALIASES)) {
    if (displayNameByIso.has(iso)) {
      isoByNormalizedName.set(normalizeLookupKey(alias), iso);
    }
  }

  cachedCountryNames = names.sort((a, b) =>
    a.localeCompare(b, undefined, {sensitivity: 'base'}),
  );
}

function resolveCountryIso(
  country: string,
  countryCode?: string,
): string | undefined {
  ensureCountryIndex();
  const code = countryCode?.trim().toUpperCase();
  if (code && displayNameByIso.has(code)) {
    return code;
  }
  const key = normalizeLookupKey(country);
  if (!key) {
    return undefined;
  }
  return isoByNormalizedName.get(key);
}

function getCachedStatesForIso(iso: string): IState[] {
  let states = statesCacheByIso.get(iso);
  if (!states) {
    states = State.getStatesOfCountry(iso);
    statesCacheByIso.set(iso, states);
  }
  return states;
}

function findMatchingStateObj(
  countryIso: string,
  rawState: string,
): IState | undefined {
  const states = getCachedStatesForIso(countryIso);
  if (states.length === 0) {
    return undefined;
  }
  const targetNorm = normalizeLookupKey(rawState);
  if (!targetNorm) {
    return undefined;
  }
  const exact = states.find(s => normalizeLookupKey(s.name) === targetNorm);
  if (exact) {
    return exact;
  }
  return states.find(s => {
    const sn = normalizeLookupKey(s.name);
    return sn.startsWith(`${targetNorm} `) || targetNorm.startsWith(`${sn} `);
  });
}

export function getCanonicalCountryName(
  country: string,
  countryCode?: string,
): string {
  const iso = resolveCountryIso(country, countryCode);
  if (iso) {
    return displayNameByIso.get(iso) ?? country.trim();
  }
  return country.trim();
}

export function getCountryCode(country: string): string | undefined {
  return resolveCountryIso(country);
}

export function getCountries(): string[] {
  ensureCountryIndex();
  return [...(cachedCountryNames ?? [])];
}

export function getStatesForCountry(country: string): string[] {
  const iso = resolveCountryIso(country);
  if (!iso) {
    const legacy = LOCATION_CATALOG[country];
    return legacy ? Object.keys(legacy) : [];
  }
  const states = getCachedStatesForIso(iso);
  if (states.length > 0) {
    return Array.from(
      new Set(states.map(s => cleanPlaceName(s.name)).filter(Boolean)),
    ).sort((a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'}));
  }
  const canonical = displayNameByIso.get(iso);
  return canonical ? [canonical] : [];
}

export function getCitiesForState(country: string, state: string): string[] {
  const iso = resolveCountryIso(country);
  const cleanState = state.trim();
  if (!iso || !cleanState) {
    return [];
  }

  const matchedState = findMatchingStateObj(iso, cleanState);
  const cacheKey = `${iso}|${
    matchedState?.isoCode ?? normalizeLookupKey(cleanState)
  }`;
  const cached = citiesCacheByKey.get(cacheKey);
  if (cached) {
    return [...cached];
  }

  const rawList = matchedState
    ? City.getCitiesOfState(iso, matchedState.isoCode)
    : [];

  let cityNames: string[] = [];
  if (rawList.length > 0) {
    const seen = new Set<string>();
    for (const item of rawList) {
      const clean = cleanPlaceName(item.name);
      const norm = clean.toLowerCase();
      if (!clean || seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      cityNames.push(clean);
    }
    cityNames.sort((a, b) =>
      a.localeCompare(b, undefined, {sensitivity: 'base'}),
    );
  } else if (!matchedState || getCachedStatesForIso(iso).length <= 1) {
    // Territory / city-state without state subdivisions: load country-level cities
    const byCountry = City.getCitiesOfCountry(iso) ?? [];
    const seen = new Set<string>();
    for (const item of byCountry) {
      const clean = cleanPlaceName(item.name);
      const norm = clean.toLowerCase();
      if (!clean || seen.has(norm)) {
        continue;
      }
      seen.add(norm);
      cityNames.push(clean);
    }
    cityNames.sort((a, b) =>
      a.localeCompare(b, undefined, {sensitivity: 'base'}),
    );
    if (cityNames.length === 0) {
      const fallbackName = displayNameByIso.get(iso) ?? cleanState;
      cityNames = [fallbackName];
    }
  } else {
    // Unitary urban borough/city-state (e.g. City of London, Singapore districts)
    cityNames = [cleanPlaceName(matchedState.name)];
  }

  citiesCacheByKey.set(cacheKey, cityNames);
  return [...cityNames];
}

export function resolveStateNameInCountry(
  country: string,
  rawState: string,
): string {
  const trimmed = rawState.trim();
  if (!trimmed) {
    return '';
  }
  const iso = resolveCountryIso(country);
  if (!iso) {
    return trimmed;
  }
  const matched = findMatchingStateObj(iso, trimmed);
  return matched ? cleanPlaceName(matched.name) : trimmed;
}

/**
 * Resolves offline latitude/longitude for any city or state from bundled
 * `country-state-city` coordinates so nearest-station AQI fallback works
 * even when an external geocoder misses small towns.
 */
export function getLocationCoordinates(
  country: string,
  state: string,
  city?: string,
): {latitude: number; longitude: number} | null {
  const iso = resolveCountryIso(country);
  if (!iso) {
    return null;
  }

  const matchedState = state.trim()
    ? findMatchingStateObj(iso, state)
    : undefined;
  const targetCityNorm = city?.trim() ? normalizeLookupKey(city) : '';

  if (targetCityNorm) {
    const cityList = matchedState
      ? City.getCitiesOfState(iso, matchedState.isoCode)
      : City.getCitiesOfCountry(iso) ?? [];

    const matchedCity =
      cityList.find(c => normalizeLookupKey(c.name) === targetCityNorm) ??
      cityList.find(c => {
        const cn = normalizeLookupKey(c.name);
        return (
          cn.startsWith(`${targetCityNorm} `) ||
          targetCityNorm.startsWith(`${cn} `)
        );
      });

    if (matchedCity) {
      const lat = Number(matchedCity.latitude);
      const lon = Number(matchedCity.longitude);
      if (Number.isFinite(lat) && Number.isFinite(lon)) {
        return {latitude: lat, longitude: lon};
      }
    }
  }

  if (matchedState) {
    const lat = Number(matchedState.latitude);
    const lon = Number(matchedState.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lon)) {
      return {latitude: lat, longitude: lon};
    }
  }

  return null;
}

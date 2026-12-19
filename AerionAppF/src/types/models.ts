export interface LocationData {
  country: string;
  state: string;
  city: string;
  /** ISO 3166-1 alpha-2 country code (e.g. "IN", "US") when resolved */
  countryCode?: string;
  /** ISO 3166-2 region/state code (e.g. "IN-GJ", "US-CA") when resolved */
  regionCode?: string;
  /** Stable geographic identifier for disambiguating same-named cities */
  placeId?: string;
  /** Public WAQI monitoring station ID so caretaker views match the patient's exact station */
  stationId?: string;
  /** Parent city or district name when detected area is a suburb/town (e.g. "Mahesana", "Ahmedabad") */
  parentCity?: string;
  /** Fine-grained local town/suburb name used for strict area AQI lookup */
  localArea?: string;
  /** Indicates whether live AQI matched the exact area, parent city/district, or nearest station */
  aqiMatchScope?: AqiMatchScope;
  /** Human-readable English notice shown when AQI fell back to district or nearest station */
  aqiMatchNotice?: string;
}

export interface GeoCoordinates {
  latitude: number;
  longitude: number;
  accuracyMeters?: number;
  isApproximate?: boolean;
}

export type LocationPermissionStatus =
  | 'checking'
  | 'needs-explanation'
  | 'granted'
  | 'denied'
  | 'blocked'
  | 'services-disabled'
  | 'unavailable';

export interface Caretaker {
  id: string;
  fullName: string;
  firstName?: string;
  middleName?: string;
  lastName?: string;
  phone: string;
  phoneNormalized?: string;
  email: string;
  /** Permanent, globally unique mixed-character Patient Link Code assigned per caretaker */
  linkCode?: string;
}

export type MedicationReminderType = 'alarm' | 'notification';
export type MedicationRepeatMode = 'once' | 'daily' | 'weekly';

export interface MedicationItem {
  id: string;
  name: string;
  dosageType: string;
  /** 24-hour HH:mm string, e.g. "08:30" */
  time: string;
  isEnabled: boolean;
  /** 'alarm' rings like a clock alarm; 'notification' shows a styled reminder notification. Defaults to 'alarm'. */
  reminderType?: MedicationReminderType;
  /** 'once' auto-deletes when marked taken; 'daily' stays active daily; 'weekly' fires on selected repeatDays. */
  repeatMode?: MedicationRepeatMode;
  /** Weekday numbers (0=Sun .. 6=Sat) used when repeatMode === 'weekly'. */
  repeatDays?: number[];
}

export interface PatientProfile {
  authUid: string;
  /** Legacy 6-digit code (deprecated; replaced by per-caretaker linkCode) */
  patientUid?: string;
  fullName: string;
  firstName: string;
  middleName?: string;
  lastName?: string;
  phone: string;
  /** Digits-only normalized phone for uniqueness & login verification */
  phoneNormalized?: string;
  email: string;
  /** ISO date YYYY-MM-DD */
  dob: string;
  bloodGroup?: string;
  triggers: string[];
  otherTrigger?: string;
  location: LocationData;
  /** Live coarse city/state/country + public station ID synced for caretaker alerts (never raw GPS coords) */
  currentLocation?: LocationData;
  isResidencySameAsCurrent: boolean;
  /** Optional 0 to 4 caretakers */
  caretakers: Caretaker[];
  /** Active per-caretaker link codes indexed for Caretaker login lookup */
  caregiverLinkCodes?: string[];
  medications: MedicationItem[];
  onboardingCompleted?: boolean;
  updatedAt?: string;
}

export type UserRole = 'patient' | 'caretaker';

export interface AuthSession {
  role: UserRole;
  authUid: string;
  patientUid?: string;
  linkCode?: string;
  caretaker?: Caretaker;
}

export type AqiCategory =
  | 'Good'
  | 'Moderate'
  | 'Unhealthy for sensitive groups'
  | 'Unhealthy'
  | 'Very unhealthy'
  | 'Hazardous';

export interface AqiAdvisory {
  category: AqiCategory;
  rangeLabel: string;
  message: string;
  backgroundColor: string;
  borderColor: string;
  borderWidth: number;
  textColor: string;
  badgeBackground: string;
  badgeTextColor: string;
  accentStripColor: string;
  scoreColor: string;
  glowColor: string;
}

export interface AqiAttribution {
  name: string;
  url?: string;
}

export type AqiFreshnessStatus = 'live' | 'stale' | 'unavailable';
export type AqiMatchScope = 'exact' | 'district' | 'nearest';

export interface AqiForecastDay {
  day: string;
  pollutant: 'pm25' | 'pm10' | 'o3';
  avg: number;
  min?: number;
  max?: number;
}

export interface AqiReading {
  aqi: number;
  city: string;
  state: string;
  country: string;
  /** Resolved location attached atomically to this AQI reading */
  location?: LocationData;
  advisory: AqiAdvisory;
  source: 'live' | 'fallback';
  freshness?: AqiFreshnessStatus;
  stationId?: string;
  stationName?: string;
  stationUrl?: string;
  matchScope?: AqiMatchScope;
  matchedDistrict?: string;
  nearestAreaDistanceKm?: number;
  sourceNotice?: string;
  observedAt?: string;
  observedUnixSec?: number;
  attributions?: AqiAttribution[];
  updatedAt: string;
  dominantPollutant?: string;
  pm25?: number;
  pm10?: number;
  o3?: number;
  no2?: number;
  so2?: number;
  temperatureC?: number;
  humidityPct?: number;
  forecast?: AqiForecastDay[];
}

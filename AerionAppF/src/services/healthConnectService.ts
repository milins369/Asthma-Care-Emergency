import AsyncStorage from '@react-native-async-storage/async-storage';
import {NativeModules, Platform} from 'react-native';

export interface HealthConnectBrand {
  id: string;
  brand: string;
  companionApp: string;
  note: string;
}

/**
 * Strictly smartwatch / fitness-belt brands with official Google Health Connect support.
 */
export const HEALTH_CONNECT_BRANDS: readonly HealthConnectBrand[] = [
  {
    id: 'samsung',
    brand: 'Samsung',
    companionApp: 'Samsung Health',
    note: 'Galaxy Watch & Galaxy Fit sync directly via Samsung Health → Health Connect.',
  },
  {
    id: 'google',
    brand: 'Google Pixel Watch',
    companionApp: 'Fitbit',
    note: 'Pixel Watch shares heart rate & SpO₂ via Fitbit → Health Connect.',
  },
  {
    id: 'fitbit',
    brand: 'Fitbit',
    companionApp: 'Fitbit',
    note: 'Fitbit watches & bands sync natively with Google Health Connect.',
  },
  {
    id: 'garmin',
    brand: 'Garmin',
    companionApp: 'Garmin Connect',
    note: 'Enable Health Connect inside Garmin Connect → Settings.',
  },
  {
    id: 'amazfit',
    brand: 'Amazfit',
    companionApp: 'Zepp',
    note: 'Link Health Connect in Zepp → Profile → 3rd-party account linking.',
  },
  {
    id: 'oneplus',
    brand: 'OnePlus',
    companionApp: 'OHealth',
    note: 'Connect OHealth → Settings → Health Connect.',
  },
  {
    id: 'xiaomi',
    brand: 'Xiaomi / Redmi',
    companionApp: 'Mi Fitness',
    note: 'Link Health Connect inside Mi Fitness → Profile → Third-party data.',
  },
  {
    id: 'fastrack',
    brand: 'Fastrack',
    companionApp: 'Fastrack Reflex',
    note: 'Enable Health Connect sync inside Fastrack Reflex if supported on your model.',
  },
  {
    id: 'others',
    brand: 'Others',
    companionApp: 'Health Connect App',
    note: 'Any smartwatch or fitness belt companion app connected to Google Health Connect shares readings automatically.',
  },
];

export interface HealthConnectStatus {
  sdkStatus: 'available' | 'not_installed' | 'unavailable' | 'unsupported';
  installed: boolean;
  hasPermissions: boolean;
  hasAnyPermission?: boolean;
}

export interface HealthConnectVitalsResult {
  heartRates: Array<{timestamp: number; bpm: number; sourceApp: string}>;
  spo2Readings: Array<{timestamp: number; spo2: number; sourceApp: string}>;
}

interface NativeHealthConnectSpec {
  getStatus(): Promise<HealthConnectStatus>;
  requestPermissions(): Promise<boolean>;
  openInstallHealthConnect(): Promise<boolean>;
  openHealthConnectSettings(): Promise<boolean>;
  readVitals(hoursBack: number): Promise<HealthConnectVitalsResult>;
}

function getNativeHc(): NativeHealthConnectSpec | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return null;
  }
  const mod = NativeModules?.AerionHealthConnect as
    | NativeHealthConnectSpec
    | undefined;
  return mod && typeof mod.getStatus === 'function' ? mod : null;
}

function accountKey(email: string): string {
  const safe = (email || 'default').trim().toLowerCase();
  return `@aerion:hc_account_v1:${safe}`;
}

export interface RememberedHealthConnectState {
  email: string;
  connected: boolean;
  selectedBrandId: string;
  connectedAt?: string;
}

export async function getRememberedHealthConnect(
  email: string,
): Promise<RememberedHealthConnectState | null> {
  try {
    const raw = await AsyncStorage.getItem(accountKey(email));
    if (!raw) {
      return null;
    }
    return JSON.parse(raw) as RememberedHealthConnectState;
  } catch {
    return null;
  }
}

export async function saveRememberedHealthConnect(
  state: RememberedHealthConnectState,
): Promise<void> {
  try {
    await AsyncStorage.setItem(accountKey(state.email), JSON.stringify(state));
  } catch {
    // Non-fatal
  }
}

export async function getHealthConnectStatus(): Promise<HealthConnectStatus> {
  const mod = getNativeHc();
  if (!mod) {
    return {
      sdkStatus: 'unsupported',
      installed: false,
      hasPermissions: false,
    };
  }
  try {
    return await mod.getStatus();
  } catch {
    return {
      sdkStatus: 'unavailable',
      installed: false,
      hasPermissions: false,
    };
  }
}

export async function requestHealthConnectPermissions(): Promise<boolean> {
  const mod = getNativeHc();
  if (!mod) {
    return false;
  }
  try {
    return await mod.requestPermissions();
  } catch {
    return false;
  }
}

export async function openInstallHealthConnect(): Promise<boolean> {
  const mod = getNativeHc();
  if (!mod) {
    return false;
  }
  return mod.openInstallHealthConnect().catch(() => false);
}

export async function openHealthConnectSettings(): Promise<boolean> {
  const mod = getNativeHc();
  if (!mod) {
    return false;
  }
  return mod.openHealthConnectSettings().catch(() => false);
}

export async function readHealthConnectVitals(
  hoursBack: number = 24,
): Promise<HealthConnectVitalsResult> {
  const mod = getNativeHc();
  if (!mod) {
    return {heartRates: [], spo2Readings: []};
  }
  return mod.readVitals(hoursBack);
}

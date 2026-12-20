import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  NativeEventEmitter,
  NativeModules,
  Platform,
  type EmitterSubscription,
} from 'react-native';

export type WearableDeviceType = 'watch' | 'belt';

export interface WearableDevice {
  id: string;
  name: string;
  rssi: number;
  paired: boolean;
  brand: string;
  deviceType: WearableDeviceType;
  supportsHr: boolean;
  supportsSpo2: boolean;
}

export interface WearableReading {
  timestamp: number;
  bpm?: number;
  spo2?: number;
  battery?: number;
  deviceId: string;
  deviceName: string;
  brand: string;
}

export interface WearableStatusEvent {
  state:
    | 'idle'
    | 'scanning'
    | 'scan_complete'
    | 'connecting'
    | 'connected'
    | 'streaming'
    | 'connected_no_gatt'
    | 'reconnecting'
    | 'disconnected'
    | 'error';
  message: string;
  deviceId?: string;
  deviceName?: string;
  hasHrStream?: boolean;
  hasSpo2Stream?: boolean;
}

export interface WearableAlertItem {
  id: string;
  timestamp: number;
  event_type: 'LOW_HEART_RATE' | 'HIGH_HEART_RATE' | 'LOW_SPO2';
  parameter: 'bpm' | 'spo2';
  measured_value: number;
  threshold: number;
  severity: 'WARNING' | 'CRITICAL';
  device: string;
  syncedToDb: boolean;
  syncNote: string;
}

export interface WearableThresholds {
  lowBpm: number;
  highBpm: number;
  lowSpo2: number;
  criticalSpo2: number;
}

export const WEARABLE_THRESHOLDS: WearableThresholds = {
  lowBpm: 65,
  highBpm: 105,
  lowSpo2: 96,
  criticalSpo2: 90,
};

export const SUPPORTED_WEARABLE_BRANDS = [
  'Titan',
  'Fastrack',
  'Garmin',
  'Amazfit',
  'Samsung',
  'Google',
  'Redmi',
  'Realme',
  'OnePlus',
  'Polar',
  'Wahoo',
  'Noise',
  'boAt',
  'Coros',
  'Fitbit',
  'Coospo',
  'Any BLE Device',
] as const;

const STORAGE_KEY = '@aerion:wearable_state_v1';

interface NativeWearableSpec {
  getBluetoothState(): Promise<{
    supported: boolean;
    enabled: boolean;
    hasPermissions: boolean;
    connected: boolean;
    deviceId: string;
    deviceName: string;
  }>;
  requestPermissions(): Promise<boolean>;
  getPairedDevices(): Promise<WearableDevice[]>;
  startScan(timeoutMs: number): Promise<boolean>;
  stopScan(): Promise<boolean>;
  connectDevice(deviceId: string, deviceName: string): Promise<boolean>;
  disconnect(): Promise<boolean>;
  addListener(eventName: string): void;
  removeListeners(count: number): void;
}

function getNativeWearable(): NativeWearableSpec | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return null;
  }
  const mod = NativeModules?.AerionWearable as NativeWearableSpec | undefined;
  return mod && typeof mod.startScan === 'function' ? mod : null;
}

export function evaluateWearableThresholds(reading: {
  bpm?: number;
  spo2?: number;
}): Array<
  Pick<
    WearableAlertItem,
    'event_type' | 'parameter' | 'measured_value' | 'threshold' | 'severity'
  >
> {
  const alerts: Array<
    Pick<
      WearableAlertItem,
      'event_type' | 'parameter' | 'measured_value' | 'threshold' | 'severity'
    >
  > = [];

  if (typeof reading.bpm === 'number' && Number.isFinite(reading.bpm)) {
    if (reading.bpm > WEARABLE_THRESHOLDS.highBpm) {
      alerts.push({
        event_type: 'HIGH_HEART_RATE',
        parameter: 'bpm',
        measured_value: reading.bpm,
        threshold: WEARABLE_THRESHOLDS.highBpm,
        severity: 'WARNING',
      });
    } else if (reading.bpm < WEARABLE_THRESHOLDS.lowBpm) {
      alerts.push({
        event_type: 'LOW_HEART_RATE',
        parameter: 'bpm',
        measured_value: reading.bpm,
        threshold: WEARABLE_THRESHOLDS.lowBpm,
        severity: 'WARNING',
      });
    }
  }

  if (typeof reading.spo2 === 'number' && Number.isFinite(reading.spo2)) {
    if (reading.spo2 < WEARABLE_THRESHOLDS.lowSpo2) {
      const isEmergency = reading.spo2 < WEARABLE_THRESHOLDS.criticalSpo2;
      alerts.push({
        event_type: 'LOW_SPO2',
        parameter: 'spo2',
        measured_value: reading.spo2,
        threshold: isEmergency
          ? WEARABLE_THRESHOLDS.criticalSpo2
          : WEARABLE_THRESHOLDS.lowSpo2,
        severity: isEmergency ? 'CRITICAL' : 'WARNING',
      });
    }
  }

  return alerts;
}

export async function getBluetoothState() {
  const mod = getNativeWearable();
  if (!mod) {
    return {
      supported: false,
      enabled: false,
      hasPermissions: false,
      connected: false,
      deviceId: '',
      deviceName: '',
    };
  }
  return mod.getBluetoothState();
}

export async function requestWearablePermissions(): Promise<boolean> {
  const mod = getNativeWearable();
  if (!mod) {
    return false;
  }
  return mod.requestPermissions();
}

export async function getPairedWearables(): Promise<WearableDevice[]> {
  const mod = getNativeWearable();
  if (!mod) {
    return [];
  }
  return mod.getPairedDevices();
}

export async function startWearableScan(timeoutMs: number = 14000): Promise<void> {
  const mod = getNativeWearable();
  if (!mod) {
    throw new Error('Bluetooth wearable scanning requires an Android device.');
  }
  await mod.startScan(timeoutMs);
}

export async function stopWearableScan(): Promise<void> {
  const mod = getNativeWearable();
  if (mod) {
    await mod.stopScan().catch(() => {});
  }
}

export async function connectWearableDevice(
  deviceId: string,
  deviceName: string,
): Promise<void> {
  const mod = getNativeWearable();
  if (!mod) {
    throw new Error('Bluetooth wearable connection requires an Android device.');
  }
  await mod.connectDevice(deviceId, deviceName);
}

export async function disconnectWearableDevice(): Promise<void> {
  const mod = getNativeWearable();
  if (mod) {
    await mod.disconnect().catch(() => {});
  }
}

export function subscribeWearableEvents(handlers: {
  onDeviceFound?: (device: WearableDevice) => void;
  onReading?: (reading: WearableReading) => void;
  onStatus?: (status: WearableStatusEvent) => void;
}): () => void {
  const mod = getNativeWearable();
  if (!mod) {
    return () => {};
  }
  const emitter = new NativeEventEmitter(mod);
  const subs: EmitterSubscription[] = [];
  if (handlers.onDeviceFound) {
    subs.push(
      emitter.addListener('AerionWearableDeviceFound', handlers.onDeviceFound),
    );
  }
  if (handlers.onReading) {
    subs.push(emitter.addListener('AerionWearableReading', handlers.onReading));
  }
  if (handlers.onStatus) {
    subs.push(emitter.addListener('AerionWearableStatus', handlers.onStatus));
  }
  return () => {
    subs.forEach(s => s.remove());
  };
}

export interface PersistedWearableState {
  selectedCategory: WearableDeviceType;
  selectedBrand: string;
  lastDevice?: WearableDevice | null;
  hrHistory: Array<{timestamp: number; bpm: number}>;
  latestSpo2?: number | null;
  latestSpo2At?: number | null;
  alerts: WearableAlertItem[];
}

export async function loadPersistedWearableState(): Promise<PersistedWearableState> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Partial<PersistedWearableState>;
      return {
        selectedCategory: parsed.selectedCategory === 'belt' ? 'belt' : 'watch',
        selectedBrand: parsed.selectedBrand || 'Titan',
        lastDevice: parsed.lastDevice ?? null,
        hrHistory: Array.isArray(parsed.hrHistory) ? parsed.hrHistory.slice(-120) : [],
        latestSpo2: typeof parsed.latestSpo2 === 'number' ? parsed.latestSpo2 : null,
        latestSpo2At: typeof parsed.latestSpo2At === 'number' ? parsed.latestSpo2At : null,
        alerts: Array.isArray(parsed.alerts) ? parsed.alerts.slice(0, 30) : [],
      };
    }
  } catch {
    // Ignore storage read errors
  }
  return {
    selectedCategory: 'watch',
    selectedBrand: 'Titan',
    lastDevice: null,
    hrHistory: [],
    latestSpo2: null,
    latestSpo2At: null,
    alerts: [],
  };
}

export async function savePersistedWearableState(
  state: PersistedWearableState,
): Promise<void> {
  try {
    await AsyncStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        ...state,
        hrHistory: state.hrHistory.slice(-120),
        alerts: state.alerts.slice(0, 30),
      }),
    );
  } catch {
    // Ignore storage write errors
  }
}

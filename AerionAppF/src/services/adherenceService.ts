import AsyncStorage from '@react-native-async-storage/async-storage';
import {isValidPatientUid} from '../utils/validation';
import {recordMedicationAdherenceApi} from './aiService';
import {consumeNativeAdherenceEvents} from './alarmService';

export type AdherenceAction = 'taken' | 'missed' | 'snoozed';

export interface AdherenceLogEntry {
  id: string;
  medicationId: string;
  medicationName: string;
  dosageType: string;
  scheduledTime: string;
  scheduledDate: string;
  action: AdherenceAction;
  onTime: boolean;
  delayMinutes: number;
  completedAt: string;
  source: string;
  syncedToBackend: boolean;
}

export const THREE_DAY_WINDOW_MS = 3 * 24 * 60 * 60 * 1000;
const STORAGE_KEY = '@aerion:adherence_3day_history_v1';

function todayIsoDate(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

/**
 * Retains strictly the last 3 days (72 hours) of medication alarm completion history.
 */
export function pruneAdherenceToThreeDays(
  entries: AdherenceLogEntry[],
  nowMs: number = Date.now(),
): AdherenceLogEntry[] {
  const cutoff = nowMs - THREE_DAY_WINDOW_MS;
  return entries.filter(item => {
    const ts = Date.parse(item.completedAt);
    return Number.isFinite(ts) && ts >= cutoff;
  });
}

export async function loadAdherenceLogs(): Promise<AdherenceLogEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(STORAGE_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const pruned = pruneAdherenceToThreeDays(parsed as AdherenceLogEntry[]);
    if (pruned.length !== parsed.length) {
      await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
    }
    return pruned;
  } catch {
    return [];
  }
}

async function saveAdherenceLogs(entries: AdherenceLogEntry[]): Promise<AdherenceLogEntry[]> {
  const pruned = pruneAdherenceToThreeDays(entries).slice(0, 200);
  try {
    await AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(pruned));
  } catch {
    // Best-effort persistence
  }
  return pruned;
}

export async function syncPendingAdherenceToBackend(
  patientId: string,
): Promise<AdherenceLogEntry[]> {
  const logs = await loadAdherenceLogs();
  const nativeRaw = await consumeNativeAdherenceEvents();

  const merged = [...logs];
  for (const ev of nativeRaw) {
    const completedIso = new Date(ev.completedAtMs || Date.now()).toISOString();
    const id = `adh_${ev.medicationId}_${ev.completedAtMs || Date.now()}_${ev.action}`;
    if (merged.some(item => item.id === id)) {
      continue;
    }
    // Stopping a ringing alarm records completed on time automatically
    const isStoppedTaken = ev.action === 'taken';
    merged.unshift({
      id,
      medicationId: ev.medicationId,
      medicationName: ev.medicationName,
      dosageType: ev.dosageType,
      scheduledTime: ev.scheduledTime,
      scheduledDate: todayIsoDate(),
      action: ev.action,
      onTime: isStoppedTaken ? true : Boolean(ev.onTime),
      delayMinutes: typeof ev.delayMinutes === 'number' ? ev.delayMinutes : 0,
      completedAt: completedIso,
      source: ev.source || 'alarm',
      syncedToBackend: false,
    });
  }

  const pruned = pruneAdherenceToThreeDays(merged);

  if (isValidPatientUid(patientId)) {
    for (let i = 0; i < pruned.length; i += 1) {
      const entry = pruned[i];
      if (entry.syncedToBackend) {
        continue;
      }
      try {
        await recordMedicationAdherenceApi({
          id: entry.id,
          patientId,
          medicationId: entry.medicationId,
          medicationName: entry.medicationName,
          dosageType: entry.dosageType,
          scheduledTime: entry.scheduledTime,
          scheduledDate: entry.scheduledDate,
          action: entry.action,
          onTime: entry.onTime,
          delayMinutes: entry.delayMinutes,
          completedAt: entry.completedAt,
          source: entry.source,
        });
        pruned[i] = {...entry, syncedToBackend: true};
      } catch {
        // Keep queued in 3-day local memory — strictly zero EventBridge calls
      }
    }
  }

  return saveAdherenceLogs(pruned);
}

export async function logManualDoseTaken(input: {
  patientId: string;
  medicationId: string;
  medicationName: string;
  dosageType: string;
  scheduledTime: string;
}): Promise<AdherenceLogEntry[]> {
  const now = new Date();
  const entry: AdherenceLogEntry = {
    id: `adh_${input.medicationId}_${now.getTime()}_taken`,
    medicationId: input.medicationId,
    medicationName: input.medicationName,
    dosageType: input.dosageType,
    scheduledTime: input.scheduledTime,
    scheduledDate: todayIsoDate(),
    action: 'taken',
    onTime: true,
    delayMinutes: 0,
    completedAt: now.toISOString(),
    source: 'alarm_completed',
    syncedToBackend: false,
  };

  const current = await loadAdherenceLogs();
  await saveAdherenceLogs([entry, ...current]);
  return syncPendingAdherenceToBackend(input.patientId);
}

export function summarizeTodayAdherence(logs: AdherenceLogEntry[]) {
  const today = todayIsoDate();
  const todays = logs.filter(l => l.scheduledDate === today);
  return {
    takenOnTime: todays.filter(l => l.action === 'taken' && l.onTime).length,
    takenLate: todays.filter(l => l.action === 'taken' && !l.onTime).length,
    snoozed: todays.filter(l => l.action === 'snoozed').length,
    missed: todays.filter(l => l.action === 'missed').length,
    takenMedIdsToday: new Set(
      todays.filter(l => l.action === 'taken').map(l => l.medicationId),
    ),
  };
}

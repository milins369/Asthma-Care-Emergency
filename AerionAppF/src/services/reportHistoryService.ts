import AsyncStorage from '@react-native-async-storage/async-storage';

export interface BreathworkSessionLog {
  completedAt: string;
  localDate: string;
  durationMinutes: number;
  language: 'en' | 'hi';
  mode: 'slow' | 'moderate';
}

export interface AqiHistoryEntry {
  timestamp: string;
  aqi: number;
  category: string;
  city: string;
  state?: string;
}

const BREATHWORK_HISTORY_KEY = '@aerion:breathwork_history_24h_v1';
const AQI_HISTORY_KEY = '@aerion:aqi_history_24h_v1';
const REPORT_CACHE_PREFIX = '@aerion:last_report_v1:';
const INSTALL_AT_KEY = '@aerion:app_installed_at_ms_v1';
const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;
const ONE_DAY_MS = 24 * 60 * 60 * 1000;

export async function ensureAndGetInstallTimestampMs(): Promise<number> {
  try {
    const raw = await AsyncStorage.getItem(INSTALL_AT_KEY);
    if (raw) {
      const parsed = Number(raw);
      if (Number.isFinite(parsed) && parsed > 0) {
        return parsed;
      }
    }
    const now = Date.now();
    await AsyncStorage.setItem(INSTALL_AT_KEY, String(now));
    return now;
  } catch {
    return Date.now();
  }
}

export function isFirst24HoursSinceInstall(
  installedAtMs: number,
  nowMs: number = Date.now(),
): boolean {
  return nowMs - installedAtMs < ONE_DAY_MS;
}

export function getLocalYmd(d: Date = new Date()): string {
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${y}-${m}-${day}`;
}

export async function recordBreathworkCompletion(entry: {
  durationMinutes: number;
  language: 'en' | 'hi';
  mode: 'slow' | 'moderate';
}): Promise<BreathworkSessionLog[]> {
  const now = new Date();
  const item: BreathworkSessionLog = {
    completedAt: now.toISOString(),
    localDate: getLocalYmd(now),
    durationMinutes: entry.durationMinutes,
    language: entry.language,
    mode: entry.mode,
  };
  const existing = await loadBreathworkHistory();
  const cutoff = Date.now() - THREE_DAYS_MS;
  const next = [item, ...existing]
    .filter(x => {
      const ts = Date.parse(x.completedAt);
      return Number.isFinite(ts) && ts >= cutoff;
    })
    .slice(0, 50);
  try {
    await AsyncStorage.setItem(BREATHWORK_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
  return next;
}

export async function loadBreathworkHistory(): Promise<BreathworkSessionLog[]> {
  try {
    const raw = await AsyncStorage.getItem(BREATHWORK_HISTORY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const cutoff = Date.now() - THREE_DAYS_MS;
    return (parsed as BreathworkSessionLog[]).filter(x => {
      const ts = Date.parse(x.completedAt);
      return Number.isFinite(ts) && ts >= cutoff;
    });
  } catch {
    return [];
  }
}

export function hasBreathworkToday(
  sessions: BreathworkSessionLog[],
  now: Date = new Date(),
): boolean {
  const today = getLocalYmd(now);
  return sessions.some(s => {
    if (s.localDate === today) {
      return true;
    }
    const ts = Date.parse(s.completedAt);
    return Number.isFinite(ts) && getLocalYmd(new Date(ts)) === today;
  });
}

export async function recordAqiHistoryEntry(entry: {
  aqi: number;
  category: string;
  city: string;
  state?: string;
}): Promise<void> {
  if (!Number.isFinite(entry.aqi) || !entry.city.trim()) {
    return;
  }
  const existing = await loadAqiHistory24h();
  const nowMs = Date.now();
  const latest = existing[0];
  if (
    latest &&
    latest.city.toLowerCase() === entry.city.trim().toLowerCase() &&
    Math.round(latest.aqi) === Math.round(entry.aqi) &&
    nowMs - Date.parse(latest.timestamp) < 15 * 60 * 1000
  ) {
    return;
  }
  const next: AqiHistoryEntry[] = [
    {
      timestamp: new Date(nowMs).toISOString(),
      aqi: Math.round(entry.aqi),
      category: entry.category,
      city: entry.city.trim(),
      state: entry.state?.trim() || '',
    },
    ...existing,
  ]
    .filter(x => {
      const ts = Date.parse(x.timestamp);
      return Number.isFinite(ts) && nowMs - ts <= ONE_DAY_MS;
    })
    .slice(0, 30);
  try {
    await AsyncStorage.setItem(AQI_HISTORY_KEY, JSON.stringify(next));
  } catch {
    // Non-fatal
  }
}

export async function loadAqiHistory24h(): Promise<AqiHistoryEntry[]> {
  try {
    const raw = await AsyncStorage.getItem(AQI_HISTORY_KEY);
    if (!raw) {
      return [];
    }
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) {
      return [];
    }
    const cutoff = Date.now() - ONE_DAY_MS;
    return (parsed as AqiHistoryEntry[]).filter(x => {
      const ts = Date.parse(x.timestamp);
      return Number.isFinite(ts) && ts >= cutoff;
    });
  } catch {
    return [];
  }
}

export async function cacheLatestReportLocally(
  patientId: string,
  payload: unknown,
): Promise<void> {
  if (!patientId) {
    return;
  }
  try {
    await AsyncStorage.setItem(
      `${REPORT_CACHE_PREFIX}${patientId}`,
      JSON.stringify(payload),
    );
  } catch {
    // Non-fatal
  }
}

export async function loadCachedReportLocally<T>(
  patientId: string,
): Promise<T | null> {
  if (!patientId) {
    return null;
  }
  try {
    const raw = await AsyncStorage.getItem(`${REPORT_CACHE_PREFIX}${patientId}`);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}

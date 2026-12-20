import AsyncStorage from '@react-native-async-storage/async-storage';
import type {NativeStackScreenProps} from '@react-navigation/native-stack';
import {
  AlertTriangle,
  ArrowLeft,
  CheckCircle2,
  Download,
  Droplets,
  HeartPulse,
  Plus,
  RefreshCw,
  Settings,
  ShieldCheck,
  Watch,
  X,
} from 'lucide-react-native';
import React, {useCallback, useEffect, useMemo, useRef, useState} from 'react';
import {
  ActivityIndicator,
  AppState,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import Svg, {Line, Rect, Text as SvgText} from 'react-native-svg';
import {
  AmbientSurface,
  DrawerScaleContainer,
} from '../components/AmbientSurface';
import {AnimatedPressable} from '../components/AnimatedPressable';
import {
  CustomBottomBar,
  type BottomTabKey,
} from '../components/CustomBottomBar';
import {ScreenTransitionEntry} from '../components/ReusableSplashScreen';
import {
  DashboardTopBar,
  useHeaderMetrics,
} from '../components/ScreenHeaderBar';
import {SideDrawer, type DrawerDestination} from '../components/SideDrawer';
import {AnimatedPopupModal} from '../components/TransitionModal';
import {useApp} from '../context/AppContext';
import {useAdaptiveKeyboardPadding} from '../hooks/useKeyboardInset';
import type {RootStackParamList} from '../navigation/types';
import {sendWearableAlertReading} from '../services/aiService';
import {
  HEALTH_CONNECT_BRANDS,
  getHealthConnectStatus,
  getRememberedHealthConnect,
  openHealthConnectSettings,
  openInstallHealthConnect,
  readHealthConnectVitals,
  requestHealthConnectPermissions,
  saveRememberedHealthConnect,
  type HealthConnectStatus,
} from '../services/healthConnectService';
import {
  WEARABLE_THRESHOLDS,
  evaluateWearableThresholds,
  loadPersistedWearableState,
  savePersistedWearableState,
  type WearableAlertItem,
} from '../services/wearableService';
import {
  FONT_FAMILIES,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../theme/theme';
import {useTheme} from '../theme/ThemeContext';
import type {ThemeColors} from '../theme/colors';
import {resolveFirstName} from '../utils/validation';

type Props = NativeStackScreenProps<RootStackParamList, 'Wearable'>;

interface HrBarBucket {
  label: string;
  startTs: number;
  endTs: number;
  min: number;
  max: number;
}

const ALERT_COOLDOWN_MS = 60_000;
const SENT_ALERT_KEYS_STORAGE = '@aerion:wearable_sent_alert_keys_v1';
const POLL_INTERVAL_MS = 15_000;
const GRAPH_WIDTH = 320;
const GRAPH_HEIGHT = 188;
const GRAPH_LEFT = 36;
const GRAPH_TOP = 30;
const GRAPH_BOTTOM = 154;

function formatClockTime(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
}

function formatDateDdMmYyyy(ts: number): string {
  const d = new Date(ts);
  return `${String(d.getDate()).padStart(2, '0')}/${String(d.getMonth() + 1).padStart(2, '0')}/${d.getFullYear()}`;
}

function isSameLocalDay(tsA: number, tsB: number): boolean {
  const a = new Date(tsA);
  const b = new Date(tsB);
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function normalizeSortedHistory(
  history: Array<{timestamp: number; bpm: number}>,
): Array<{timestamp: number; bpm: number}> {
  const valid = history
    .filter(
      h =>
        Number.isFinite(h.timestamp) &&
        h.timestamp > 0 &&
        Number.isFinite(h.bpm),
    )
    .sort((a, b) => a.timestamp - b.timestamp);
  const deduped: Array<{timestamp: number; bpm: number}> = [];
  for (const item of valid) {
    const prev = deduped[deduped.length - 1];
    if (prev && prev.timestamp === item.timestamp && prev.bpm === item.bpm) {
      continue;
    }
    deduped.push(item);
  }
  return deduped;
}

function buildHrBuckets(
  recent: Array<{timestamp: number; bpm: number}>,
): HrBarBucket[] {
  if (recent.length === 0) {
    return [];
  }
  const bucketCount = Math.min(16, Math.max(1, recent.length));
  const chunkSize = Math.ceil(recent.length / bucketCount);
  const buckets: HrBarBucket[] = [];

  for (let i = 0; i < recent.length; i += chunkSize) {
    const slice = recent.slice(i, i + chunkSize);
    const bpms = slice.map(s => s.bpm);
    const endSample = slice[slice.length - 1];
    buckets.push({
      label: formatClockTime(endSample.timestamp),
      startTs: slice[0].timestamp,
      endTs: endSample.timestamp,
      min: Math.round(Math.min(...bpms)),
      max: Math.round(Math.max(...bpms)),
    });
  }
  return buckets;
}

function HeartRateRangeGraph({
  history,
}: {
  history: Array<{timestamp: number; bpm: number}>;
}) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(
    () => createStyles(colors, isDark),
    [colors, isDark],
  );
  const hrAccent = isDark ? colors.wearablePink : '#FF4E6D';
  const sorted = useMemo(() => normalizeSortedHistory(history), [history]);
  const recent = useMemo(() => sorted.slice(-64), [sorted]);
  const buckets = useMemo(() => buildHrBuckets(recent), [recent]);
  if (buckets.length === 0 || recent.length === 0) {
    return (
      <View style={styles.emptyGraphWrap}>
        <HeartPulse size={30} color={hrAccent} strokeWidth={2} />
        <Text style={styles.emptyGraphTitle}>Waiting for Heart Rate Data</Text>
        <Text style={styles.emptyGraphSub}>
          Connect Google Health Connect below. Heart rate readings synced from
          your smartwatch companion app will appear here automatically.
        </Text>
      </View>
    );
  }

  const allMin = Math.min(...buckets.map(b => b.min));
  const allMax = Math.max(...buckets.map(b => b.max));
  const yMin = Math.max(35, Math.floor((allMin - 10) / 5) * 5);
  const yMax = Math.min(210, Math.ceil((allMax + 12) / 5) * 5);
  const span = Math.max(20, yMax - yMin);
  const plotHeight = GRAPH_BOTTOM - GRAPH_TOP;

  const yFor = (val: number) =>
    GRAPH_BOTTOM - ((val - yMin) / span) * plotHeight;

  const maxIdx = buckets.reduce(
    (best, b, i) => (b.max >= buckets[best].max ? i : best),
    0,
  );
  const minIdx = buckets.reduce(
    (best, b, i) => (b.min <= buckets[best].min ? i : best),
    0,
  );

  const midTick = Math.round((yMin + yMax) / 2);
  const firstTs = recent[0].timestamp;
  const latestTs = recent[recent.length - 1].timestamp;
  const midTs = recent[Math.floor(recent.length / 2)].timestamp;
  const nowMs = Date.now();
  const isFirstOlderDay = !isSameLocalDay(firstTs, nowMs);
  const isFromOlderDay = !isSameLocalDay(latestTs, nowMs);
  const showMidLabel = recent.length >= 4 && latestTs - firstTs >= 120_000;
  const slotWidth = (GRAPH_WIDTH - GRAPH_LEFT - 14) / Math.max(1, buckets.length);
  const barWidth = Math.min(11, Math.max(6, slotWidth * 0.48));

  return (
    <View style={styles.svgContainer}>
      {isFromOlderDay ? (
        <Text style={styles.staleDateBanner} testID="wearable-last-day-note">
          Last updates were from {formatClockTime(latestTs)} on{' '}
          {formatDateDdMmYyyy(latestTs)}
        </Text>
      ) : null}
      <Svg
        width="100%"
        height={GRAPH_HEIGHT}
        viewBox={`0 0 ${GRAPH_WIDTH} ${GRAPH_HEIGHT}`}>
        {[yMin, midTick, yMax].map((tick, idx) => (
          <React.Fragment key={idx}>
            <Line
              x1={GRAPH_LEFT}
              y1={yFor(tick)}
              x2={GRAPH_WIDTH - 10}
              y2={yFor(tick)}
              stroke="rgba(255,255,255,0.09)"
              strokeWidth={1}
              strokeDasharray="3,4"
            />
            <SvgText
              x={GRAPH_LEFT - 6}
              y={yFor(tick) + 3.5}
              fill="rgba(255,255,255,0.62)"
              fontFamily="AmazonEmber-Bold"
              fontSize="9.5"
              textAnchor="end">
              {tick}
            </SvgText>
          </React.Fragment>
        ))}

        {/* Y-axis unit label */}
        <SvgText
          x={4}
          y={14}
          fill="rgba(255,255,255,0.52)"
          fontFamily="AmazonEmber-Bold"
          fontSize="8.5"
          textAnchor="start">
          BPM
        </SvgText>

        {buckets.map((bucket, i) => {
          const cx = GRAPH_LEFT + 4 + i * slotWidth + slotWidth / 2;
          const topY = yFor(bucket.max);
          const botY = yFor(bucket.min);
          const height = Math.max(barWidth, botY - topY);
          const isAbnormal =
            bucket.max > WEARABLE_THRESHOLDS.highBpm ||
            bucket.min < WEARABLE_THRESHOLDS.lowBpm;
          return (
            <Rect
              key={`${bucket.label}-${i}`}
              x={cx - barWidth / 2}
              y={Math.min(topY, GRAPH_BOTTOM - barWidth)}
              width={barWidth}
              height={height}
              rx={barWidth / 2}
              ry={barWidth / 2}
              fill={isAbnormal ? '#FF3B5C' : '#F44369'}
            />
          );
        })}

        <SvgText
          x={GRAPH_LEFT + 4 + maxIdx * slotWidth + slotWidth / 2}
          y={Math.max(12, yFor(buckets[maxIdx].max) - 16)}
          fill="rgba(255,255,255,0.72)"
          fontFamily="AmazonEmber-Bold"
          fontSize="8.5"
          textAnchor="middle">
          MAX
        </SvgText>
        <SvgText
          x={GRAPH_LEFT + 4 + maxIdx * slotWidth + slotWidth / 2}
          y={Math.max(23, yFor(buckets[maxIdx].max) - 5)}
          fill={hrAccent}
          fontFamily="AmazonEmber-Bold"
          fontSize="11.5"
          textAnchor="middle">
          {buckets[maxIdx].max}
        </SvgText>

        <SvgText
          x={GRAPH_LEFT + 4 + minIdx * slotWidth + slotWidth / 2}
          y={Math.min(GRAPH_HEIGHT - 18, yFor(buckets[minIdx].min) + 12)}
          fill="rgba(255,255,255,0.72)"
          fontFamily="AmazonEmber-Bold"
          fontSize="8.5"
          textAnchor="middle">
          MIN
        </SvgText>
        <SvgText
          x={GRAPH_LEFT + 4 + minIdx * slotWidth + slotWidth / 2}
          y={Math.min(GRAPH_HEIGHT - 7, yFor(buckets[minIdx].min) + 23)}
          fill={hrAccent}
          fontFamily="AmazonEmber-Bold"
          fontSize="11.5"
          textAnchor="middle">
          {buckets[minIdx].min}
        </SvgText>

        <SvgText
          x={GRAPH_LEFT + 2}
          y={GRAPH_HEIGHT - 3}
          fill="rgba(255,255,255,0.58)"
          fontFamily="AmazonEmber-Bold"
          fontSize="8.8"
          textAnchor="start">
          {formatClockTime(firstTs)}
          {isFirstOlderDay ? ` (${formatDateDdMmYyyy(firstTs)})` : ''}
        </SvgText>
        {showMidLabel ? (
          <SvgText
            x={(GRAPH_LEFT + GRAPH_WIDTH - 10) / 2}
            y={GRAPH_HEIGHT - 3}
            fill="rgba(255,255,255,0.44)"
            fontFamily="AmazonEmber-Bold"
            fontSize="8.5"
            textAnchor="middle">
            {formatClockTime(midTs)}
          </SvgText>
        ) : null}
        <SvgText
          x={GRAPH_WIDTH - 10}
          y={GRAPH_HEIGHT - 3}
          fill="rgba(255,255,255,0.58)"
          fontFamily="AmazonEmber-Bold"
          fontSize="8.8"
          textAnchor="end">
          {formatClockTime(latestTs)}
          {isFromOlderDay ? ` (${formatDateDdMmYyyy(latestTs)})` : ''}
        </SvgText>
      </Svg>
    </View>
  );
}

export function WearableScreen({navigation}: Props) {
  const {colors, isDark} = useTheme();
  const styles = React.useMemo(() => createStyles(colors, isDark), [colors, isDark]);
  const {patient, session, signOut} = useApp();
  const {contentTopPadding} = useHeaderMetrics();
  const {contentBottomPadding, onKeyboardContainerLayout} =
    useAdaptiveKeyboardPadding(132);
  const patientUid = patient?.patientUid ?? session?.patientUid ?? '';
  const loginEmail = (patient?.email || '').trim();

  const [drawerOpen, setDrawerOpen] = useState(false);
  const [selectedBrandId, setSelectedBrandId] = useState<string>('samsung');
  const [hcStatus, setHcStatus] = useState<HealthConnectStatus | null>(null);
  const [rememberedConnected, setRememberedConnected] = useState(false);
  const [syncing, setSyncing] = useState(false);
  const [lastSyncLabel, setLastSyncLabel] = useState<string>('');

  const [hrHistory, setHrHistory] = useState<
    Array<{timestamp: number; bpm: number}>
  >([]);
  const [latestBpm, setLatestBpm] = useState<number | null>(null);
  const [latestSpo2, setLatestSpo2] = useState<number | null>(null);
  const [latestSpo2At, setLatestSpo2At] = useState<number | null>(null);
  const [alerts, setAlerts] = useState<WearableAlertItem[]>([]);

  const [manualModalVisible, setManualModalVisible] = useState(false);
  const [manualBpm, setManualBpm] = useState('');
  const [manualSpo2, setManualSpo2] = useState('');
  const [manualError, setManualError] = useState<string | null>(null);

  const lastAlertSentRef = useRef<Record<string, {ts: number; severity: string}>>(
    {},
  );
  const sentAlertKeysRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    AsyncStorage.getItem(SENT_ALERT_KEYS_STORAGE)
      .then(raw => {
        if (raw) {
          const arr = JSON.parse(raw) as unknown;
          if (Array.isArray(arr)) {
            sentAlertKeysRef.current = new Set(arr.map(String));
          }
        }
      })
      .catch(() => {});
  }, []);
  const persistedRef = useRef({
    selectedCategory: 'watch' as const,
    selectedBrand: 'Samsung',
    lastDevice: null,
    hrHistory: [] as Array<{timestamp: number; bpm: number}>,
    latestSpo2: null as number | null,
    latestSpo2At: null as number | null,
    alerts: [] as WearableAlertItem[],
  });

  const selectedBrandObj =
    HEALTH_CONNECT_BRANDS.find(b => b.id === selectedBrandId) ??
    HEALTH_CONNECT_BRANDS[0];

  const persistNow = useCallback(
    (patch: Partial<typeof persistedRef.current>) => {
      persistedRef.current = {...persistedRef.current, ...patch};
      savePersistedWearableState(persistedRef.current).catch(() => {});
    },
    [],
  );

  const evaluateAndRecordAlerts = useCallback(
    async (
      reading: {bpm?: number; spo2?: number; timestamp: number},
      deviceName: string,
      options?: {bypassCooldown?: boolean},
    ) => {
      const detected = evaluateWearableThresholds({
        bpm: reading.bpm,
        spo2: reading.spo2,
      });
      if (detected.length === 0) {
        return;
      }

      const nowMs = Date.now();
      const minuteBucket = Math.floor(reading.timestamp / 60_000);
      const freshDetected = detected.filter(alert => {
        const key = `${alert.parameter}:${alert.event_type}:${Math.round(alert.measured_value)}:${minuteBucket}`;
        return !sentAlertKeysRef.current.has(key);
      });
      if (freshDetected.length === 0) {
        return;
      }

      if (!options?.bypassCooldown) {
        const shouldSend = freshDetected.some(alert => {
          const prev = lastAlertSentRef.current[alert.parameter];
          if (!prev) {
            return true;
          }
          if (alert.severity === 'CRITICAL' && prev.severity !== 'CRITICAL') {
            return true;
          }
          return nowMs - prev.ts >= ALERT_COOLDOWN_MS;
        });
        if (!shouldSend) {
          return;
        }
      }

      freshDetected.forEach(a => {
        lastAlertSentRef.current[a.parameter] = {
          ts: nowMs,
          severity: a.severity,
        };
      });

      let savedOk = false;
      if (patientUid) {
        try {
          const resp = await sendWearableAlertReading({
            patientId: patientUid,
            device: selectedBrandObj.brand,
            deviceModel: deviceName,
            bpm: reading.bpm ?? null,
            spo2: reading.spo2 ?? null,
            timestamp: new Date(reading.timestamp).toISOString(),
          });
          savedOk = resp.events_published > 0;
        } catch {
          savedOk = false;
        }
      }

      if (savedOk) {
        freshDetected.forEach(alert => {
          const key = `${alert.parameter}:${alert.event_type}:${Math.round(alert.measured_value)}:${minuteBucket}`;
          sentAlertKeysRef.current.add(key);
        });
        const trimmed = Array.from(sentAlertKeysRef.current).slice(-60);
        sentAlertKeysRef.current = new Set(trimmed);
        AsyncStorage.setItem(
          SENT_ALERT_KEYS_STORAGE,
          JSON.stringify(trimmed),
        ).catch(() => {});
      }

      const newItems: WearableAlertItem[] = freshDetected.map((d, idx) => ({
        id: `wa_${nowMs}_${idx}_${d.parameter}`,
        timestamp: reading.timestamp,
        ...d,
        device: deviceName,
        syncedToDb: savedOk,
        syncNote: savedOk ? 'Recorded' : 'Saved on device',
      }));
      setAlerts(prev => {
        const next = [...newItems, ...prev].slice(0, 20);
        persistNow({alerts: next});
        return next;
      });
    },
    [patientUid, persistNow, selectedBrandObj.brand],
  );

  const syncFromHealthConnect = useCallback(async () => {
    setSyncing(true);
    try {
      const data = await readHealthConnectVitals(48);
      if (data.heartRates.length > 0) {
        const mapped = normalizeSortedHistory(
          data.heartRates.map(h => ({
            timestamp: h.timestamp,
            bpm: Math.round(h.bpm),
          })),
        );
        if (mapped.length > 0) {
          const latest = mapped[mapped.length - 1];
          setHrHistory(mapped);
          setLatestBpm(latest.bpm);
          persistNow({hrHistory: mapped});
          setLastSyncLabel(
            isSameLocalDay(latest.timestamp, Date.now())
              ? `Last reading ${formatClockTime(latest.timestamp)}`
              : `Last reading ${formatClockTime(latest.timestamp)} on ${formatDateDdMmYyyy(latest.timestamp)}`,
          );
          // Send the most recent abnormal HR reading from the last 24h (not only the final point)
          const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
          const latestAbnormalHr = [...mapped]
            .reverse()
            .find(
              item =>
                item.timestamp >= cutoff24h &&
                (item.bpm > WEARABLE_THRESHOLDS.highBpm ||
                  item.bpm < WEARABLE_THRESHOLDS.lowBpm),
            );
          if (latestAbnormalHr) {
            await evaluateAndRecordAlerts(
              {bpm: latestAbnormalHr.bpm, timestamp: latestAbnormalHr.timestamp},
              selectedBrandObj.companionApp,
            );
          }
        }
      }
      if (data.spo2Readings.length > 0) {
        const sortedSp = [...data.spo2Readings].sort(
          (a, b) => a.timestamp - b.timestamp,
        );
        const latestSp = sortedSp[sortedSp.length - 1];
        const cleanSpo2 = Math.round(latestSp.spo2 * 10) / 10;
        setLatestSpo2(cleanSpo2);
        setLatestSpo2At(latestSp.timestamp);
        persistNow({latestSpo2: cleanSpo2, latestSpo2At: latestSp.timestamp});
        const cutoff24h = Date.now() - 24 * 60 * 60 * 1000;
        const latestAbnormalSp = [...sortedSp]
          .reverse()
          .find(
            item =>
              item.timestamp >= cutoff24h &&
              item.spo2 < WEARABLE_THRESHOLDS.lowSpo2,
          );
        if (latestAbnormalSp) {
          await evaluateAndRecordAlerts(
            {
              spo2: Math.round(latestAbnormalSp.spo2 * 10) / 10,
              timestamp: latestAbnormalSp.timestamp,
            },
            selectedBrandObj.companionApp,
          );
        }
      }
      if (data.heartRates.length === 0 && data.spo2Readings.length === 0) {
        setLastSyncLabel('No new watch reading');
      }
    } catch {
      // Quietly keep existing data
    } finally {
      setSyncing(false);
    }
  }, [evaluateAndRecordAlerts, persistNow, selectedBrandObj.companionApp]);

  const refreshHcStatus = useCallback(async () => {
    const status = await getHealthConnectStatus();
    setHcStatus(status);
    if (status.hasPermissions) {
      setRememberedConnected(true);
      await saveRememberedHealthConnect({
        email: loginEmail,
        connected: true,
        selectedBrandId,
        connectedAt: new Date().toISOString(),
      });
      syncFromHealthConnect().catch(() => {});
    }
  }, [loginEmail, selectedBrandId, syncFromHealthConnect]);

  useEffect(() => {
    loadPersistedWearableState()
      .then(saved => {
        persistedRef.current = {
          selectedCategory: 'watch',
          selectedBrand: saved.selectedBrand || 'Samsung',
          lastDevice: null,
          hrHistory: saved.hrHistory,
          latestSpo2: saved.latestSpo2 ?? null,
          latestSpo2At: saved.latestSpo2At ?? null,
          alerts: saved.alerts,
        };
        setHrHistory(saved.hrHistory);
        if (saved.hrHistory.length > 0) {
          setLatestBpm(saved.hrHistory[saved.hrHistory.length - 1].bpm);
        }
        setLatestSpo2(saved.latestSpo2 ?? null);
        setLatestSpo2At(saved.latestSpo2At ?? null);
        setAlerts(saved.alerts);
      })
      .catch(() => {});

    getRememberedHealthConnect(loginEmail)
      .then(mem => {
        if (mem?.selectedBrandId) {
          setSelectedBrandId(mem.selectedBrandId);
        }
        if (mem?.connected) {
          setRememberedConnected(true);
        }
      })
      .catch(() => {});

    refreshHcStatus().catch(() => {});

    const sub = AppState.addEventListener('change', state => {
      if (state === 'active') {
        refreshHcStatus().catch(() => {});
      }
    });
    return () => sub.remove();
  }, [loginEmail]);

  useEffect(() => {
    if (!hcStatus?.hasPermissions) {
      return;
    }
    const timer = setInterval(() => {
      syncFromHealthConnect().catch(() => {});
    }, POLL_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [hcStatus?.hasPermissions, syncFromHealthConnect]);

  const handleConnectHealthConnect = async () => {
    const granted = await requestHealthConnectPermissions();
    if (granted) {
      setRememberedConnected(true);
      await saveRememberedHealthConnect({
        email: loginEmail,
        connected: true,
        selectedBrandId,
        connectedAt: new Date().toISOString(),
      });
    }
    await refreshHcStatus();
  };

  const handleSelectBrand = async (brandId: string) => {
    setSelectedBrandId(brandId);
    const brand =
      HEALTH_CONNECT_BRANDS.find(b => b.id === brandId) ??
      HEALTH_CONNECT_BRANDS[0];
    persistNow({selectedBrand: brand.brand});
    await saveRememberedHealthConnect({
      email: loginEmail,
      connected: rememberedConnected || Boolean(hcStatus?.hasPermissions),
      selectedBrandId: brandId,
    });
  };

  const handleSaveManualReading = async () => {
    setManualError(null);
    const parsedBpm = manualBpm.trim() ? Number(manualBpm.trim()) : undefined;
    const parsedSpo2 = manualSpo2.trim()
      ? Number(manualSpo2.trim())
      : undefined;

    if (parsedBpm === undefined && parsedSpo2 === undefined) {
      setManualError('Enter Heart Rate and/or SpO₂.');
      return;
    }
    if (
      parsedBpm !== undefined &&
      (!Number.isFinite(parsedBpm) || parsedBpm < 25 || parsedBpm > 250)
    ) {
      setManualError('BPM must be between 25 and 250.');
      return;
    }
    if (
      parsedSpo2 !== undefined &&
      (!Number.isFinite(parsedSpo2) || parsedSpo2 < 40 || parsedSpo2 > 100)
    ) {
      setManualError('SpO₂ must be between 40% and 100%.');
      return;
    }

    const ts = Date.now();
    setManualModalVisible(false);
    setManualBpm('');
    setManualSpo2('');

    if (parsedBpm !== undefined) {
      const cleanBpm = Math.round(parsedBpm);
      setLatestBpm(cleanBpm);
      setHrHistory(prev => {
        const next = [...prev, {timestamp: ts, bpm: cleanBpm}].slice(-120);
        persistNow({hrHistory: next});
        return next;
      });
    }
    if (parsedSpo2 !== undefined) {
      const cleanSpo2 = Math.round(parsedSpo2 * 10) / 10;
      setLatestSpo2(cleanSpo2);
      setLatestSpo2At(ts);
      persistNow({latestSpo2: cleanSpo2, latestSpo2At: ts});
    }
    await evaluateAndRecordAlerts(
      {bpm: parsedBpm, spo2: parsedSpo2, timestamp: ts},
      `${selectedBrandObj.brand} (${selectedBrandObj.companionApp})`,
      {bypassCooldown: true},
    );
  };

  const bpmStatus =
    latestBpm === null
      ? {label: 'Waiting', color: colors.neutral}
      : latestBpm > WEARABLE_THRESHOLDS.highBpm
        ? {label: 'Elevated', color: colors.wearablePink}
        : latestBpm < WEARABLE_THRESHOLDS.lowBpm
          ? {label: 'Low', color: colors.wearableAmber}
          : {label: 'Normal', color: colors.wearableGreen};

  const spo2Status =
    latestSpo2 === null
      ? {label: 'Waiting', color: colors.neutral}
      : latestSpo2 < WEARABLE_THRESHOLDS.criticalSpo2
        ? {label: 'Emergency', color: colors.wearablePink}
        : latestSpo2 < WEARABLE_THRESHOLDS.lowSpo2
          ? {label: 'Low', color: colors.wearableAmber}
          : {label: 'Normal', color: colors.wearableGreen};

  const isHcConnected = Boolean(hcStatus?.hasPermissions);
  const showHcInstallCard =
    hcStatus !== null &&
    (hcStatus.sdkStatus === 'not_installed' ||
      hcStatus.sdkStatus === 'unavailable');
  const showHcConnectCard =
    hcStatus !== null &&
    hcStatus.installed &&
    !hcStatus.hasPermissions &&
    !rememberedConnected;

  const handleBottomTab = (tab: BottomTabKey) => {
    if (tab === 'Medications') {
      navigation.navigate('Medications');
    } else if (tab === 'Tab2') {
      return;
    } else if (tab === 'Tab3') {
      navigation.navigate('Breathwork');
    } else {
      navigation.navigate('FaqChat');
    }
  };

  const handleSignOut = async () => {
    await signOut();
    navigation.reset({
      index: 0,
      routes: [{name: 'SplashRole', params: {skipAnimation: true}}],
    });
  };

  return (
    <View style={styles.root} onLayout={onKeyboardContainerLayout}>
      <StatusBar
        translucent
        backgroundColor="transparent"
        barStyle={isDark ? 'light-content' : 'dark-content'}
      />
      <DrawerScaleContainer isDrawerOpen={drawerOpen}>
        <ScreenTransitionEntry duration={260} translateYStart={6}>
          <View style={styles.safeArea}>
            <ScrollView
              style={styles.scroll}
              contentContainerStyle={[
                styles.scrollContent,
                {
                  paddingTop: contentTopPadding,
                  paddingBottom: contentBottomPadding,
                },
              ]}
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}>
              <AnimatedPressable
                captureOrigin={false}
                onPress={() =>
                  navigation.navigate('Home', {scrollToTopAt: Date.now()})
                }
                style={styles.backToDashPill}>
                <ArrowLeft size={16} color={colors.black} strokeWidth={2.3} />
                <Text style={styles.backToDashText}>Dashboard</Text>
              </AnimatedPressable>

              <Text style={styles.pageTitle}>Smartwatch / Fitness Belt</Text>
              <Text style={styles.pageSubtitle}>
                Sync heart rate and SpO₂ seamlessly through Google Health
                Connect.
              </Text>

              {/* Install Health Connect prompt (shown when missing) */}
              {showHcInstallCard ? (
                <AmbientSurface
                  backgroundColor={colors.warmAlert}
                  borderRadius={RADII.squircle}
                  style={styles.hcPromptCard}>
                  <View style={styles.hcPromptHeader}>
                    <Download size={20} color={colors.black} />
                    <Text style={styles.hcPromptTitle}>
                      Install Google Health Connect
                    </Text>
                  </View>
                  <Text style={styles.hcPromptBody}>
                    Install Google Health Connect to sync heart rate and blood
                    oxygen data from your smartwatch{loginEmail ? ` (${loginEmail})` : ''}.
                  </Text>
                  <TouchableOpacity
                    onPress={() => openInstallHealthConnect().catch(() => {})}
                    style={styles.hcPrimaryBtn}>
                    <Text style={styles.hcPrimaryBtnText}>
                      Install Health Connect
                    </Text>
                  </TouchableOpacity>
                </AmbientSurface>
              ) : null}

              {/* First-time Connect Health Connect prompt (never repeats once connected!) */}
              {showHcConnectCard ? (
                <AmbientSurface
                  backgroundColor={colors.tonalBlue}
                  borderRadius={RADII.squircle}
                  style={styles.hcPromptCard}>
                  <View style={styles.hcPromptHeader}>
                    <ShieldCheck size={20} color={colors.black} />
                    <Text style={styles.hcPromptTitle}>
                      Connect Health Connect
                    </Text>
                  </View>
                  <Text style={styles.hcPromptBody}>
                    Sign in to Health Connect using{' '}
                    {loginEmail || 'your Aerion email'} and allow Heart Rate &
                    Blood Oxygen access to view live watch data here.
                  </Text>
                  <TouchableOpacity
                    onPress={handleConnectHealthConnect}
                    style={styles.hcPrimaryBtn}>
                    <Text style={styles.hcPrimaryBtnText}>
                      Connect Health Connect
                    </Text>
                  </TouchableOpacity>
                </AmbientSurface>
              ) : null}

              {/* Dark Grey/Black Heart Rate Range-Bar Graph Card */}
              <View style={styles.darkVitalsCard} testID="wearable-hr-card">
                <View style={styles.darkCardHeader}>
                  <View style={styles.darkTitleRow}>
                    <HeartPulse size={18} color={colors.wearablePink} strokeWidth={2.4} />
                    <Text style={styles.darkCardTitle}>Heart Rate</Text>
                  </View>
                  <View
                    style={[
                      styles.statusDotPill,
                      {borderColor: bpmStatus.color},
                    ]}>
                    <Text
                      style={[styles.statusDotText, {color: bpmStatus.color}]}>
                      {bpmStatus.label}
                    </Text>
                  </View>
                </View>

                <View style={styles.hrHeroRow}>
                  <Text style={styles.hrBigValue}>
                    {latestBpm !== null ? latestBpm : '--'}
                  </Text>
                  <Text style={styles.hrBigUnit}>BPM</Text>
                  {isHcConnected ? (
                    <TouchableOpacity
                      onPress={() => syncFromHealthConnect().catch(() => {})}
                      style={styles.syncMiniPill}>
                      {syncing ? (
                        <ActivityIndicator size="small" color="#A8CFF0" />
                      ) : (
                        <RefreshCw size={12} color="#A8CFF0" />
                      )}
                      <Text style={styles.syncMiniText}>
                        {syncing ? 'Syncing' : lastSyncLabel || 'Sync'}
                      </Text>
                    </TouchableOpacity>
                  ) : null}
                </View>

                <HeartRateRangeGraph history={hrHistory} />
              </View>

              {/* Dark Grey/Black Blood Oxygen (SpO2) Card */}
              <View style={styles.darkSpo2Card} testID="wearable-spo2-card">
                <View style={styles.darkCardHeader}>
                  <View style={styles.darkTitleRow}>
                    <Droplets size={18} color={colors.wearableBlue} strokeWidth={2.3} />
                    <Text style={styles.darkCardTitle}>Blood Oxygen</Text>
                  </View>
                  <View
                    style={[
                      styles.statusDotPill,
                      {borderColor: spo2Status.color},
                    ]}>
                    <Text
                      style={[styles.statusDotText, {color: spo2Status.color}]}>
                      {spo2Status.label}
                    </Text>
                  </View>
                </View>
                <View style={styles.spo2BodyRow}>
                  <Text style={styles.spo2BigValue}>
                    {latestSpo2 !== null ? `${latestSpo2}%` : '--%'}
                  </Text>
                  <View style={styles.spo2Meta}>
                    <Text style={styles.spo2MetaTitle}>SpO₂ Saturation</Text>
                    <Text style={styles.spo2MetaSub}>
                      {latestSpo2At
                        ? isSameLocalDay(latestSpo2At, Date.now())
                          ? `Updated ${formatClockTime(latestSpo2At)}`
                          : `Last update: ${formatClockTime(latestSpo2At)} on ${formatDateDdMmYyyy(latestSpo2At)}`
                        : 'Synced via Google Health Connect'}
                    </Text>
                  </View>
                </View>
              </View>

              {/* Health Connect Supported Smartwatch / Fitness Belt Brands ONLY */}
              <Text style={styles.sectionHeading}>
                Health Connect Compatible Brands
              </Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.brandScroll}>
                {HEALTH_CONNECT_BRANDS.map(item => {
                  const selected = selectedBrandId === item.id;
                  return (
                    <TouchableOpacity
                      key={item.id}
                      onPress={() => handleSelectBrand(item.id)}
                      style={[
                        styles.brandChip,
                        selected && styles.brandChipActive,
                      ]}>
                      <Text
                        style={[
                          styles.brandChipText,
                          selected && styles.brandChipTextActive,
                        ]}>
                        {item.brand}
                      </Text>
                    </TouchableOpacity>
                  );
                })}
              </ScrollView>

              <AmbientSurface
                backgroundColor={colors.tonalBlue}
                borderRadius={RADII.squircle}
                style={styles.connectCard}>
                <View style={styles.connectHeader}>
                  <Watch size={20} color={colors.black} />
                  <Text style={styles.connectTitle}>
                    {selectedBrandObj.brand} • {selectedBrandObj.companionApp}
                  </Text>
                </View>
                <Text style={styles.connectStatus}>{selectedBrandObj.note}</Text>

                {isHcConnected ? (
                  <View style={styles.connectedBadgeRow}>
                    <CheckCircle2
                      size={16}
                      color={isDark ? colors.wearableGreen : '#1E8E4E'}
                    />
                    <Text style={styles.connectedBadgeText}>
                      Health Connect linked
                      {loginEmail ? ` (${loginEmail})` : ''}
                    </Text>
                  </View>
                ) : null}

                <View style={styles.connectActions}>
                  <TouchableOpacity
                    onPress={() => {
                      if (showHcInstallCard) {
                        openInstallHealthConnect().catch(() => {});
                      } else if (isHcConnected) {
                        syncFromHealthConnect().catch(() => {});
                      } else {
                        handleConnectHealthConnect().catch(() => {});
                      }
                    }}
                    style={styles.primaryActionBtn}>
                    <Text style={styles.primaryActionText}>
                      {showHcInstallCard
                        ? 'Install Health Connect'
                        : isHcConnected
                          ? 'Refresh Watch Data'
                          : 'Connect Account'}
                    </Text>
                  </TouchableOpacity>

                  <TouchableOpacity
                    onPress={() => {
                      setManualError(null);
                      setManualModalVisible(true);
                    }}
                    style={styles.manualBtn}
                    testID="wearable-manual-sync-btn">
                    <Plus size={15} color={colors.black} />
                    <Text style={styles.manualBtnText}>Log Reading</Text>
                  </TouchableOpacity>
                </View>

                {hcStatus?.installed ? (
                  <TouchableOpacity
                    onPress={() => openHealthConnectSettings().catch(() => {})}
                    style={styles.manageHcRow}>
                    <Settings size={13} color={colors.textSecondary} />
                    <Text style={styles.manageHcText}>
                      Manage Health Connect permissions
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </AmbientSurface>

              {/* Recent Vitals Alerts — zero backend/database disclosure! */}
              {alerts.length > 0 ? (
                <>
                  <Text style={styles.sectionHeading}>Recent Vitals Alerts</Text>
                  <View style={styles.alertList}>
                    {alerts.slice(0, 6).map(item => {
                      const isCritical = item.severity === 'CRITICAL';
                      return (
                        <View
                          key={item.id}
                          style={[
                            styles.alertCard,
                            isCritical && styles.alertCardCritical,
                          ]}>
                          <AlertTriangle
                            size={18}
                            color={
                              isCritical
                                ? isDark
                                  ? colors.emergencyRed
                                  : '#D32F2F'
                                : '#7A4B00'
                            }
                          />
                          <View style={styles.alertCardBody}>
                            <Text
                              style={[
                                styles.alertCardTitle,
                                !isCritical && isDark && {color: '#1A1D21'},
                              ]}>
                              {isCritical ? 'Emergency • ' : 'Attention • '}
                              {item.parameter === 'spo2'
                                ? `SpO₂ ${item.measured_value}%`
                                : `HR ${Math.round(item.measured_value)} BPM`}
                            </Text>
                            <Text
                              style={[
                                styles.alertCardMeta,
                                !isCritical && isDark && {color: '#3A3F47'},
                              ]}>
                              {formatClockTime(item.timestamp)} • {item.device}
                            </Text>
                          </View>
                        </View>
                      );
                    })}
                  </View>
                </>
              ) : null}
            </ScrollView>

            <CustomBottomBar
              activeTab="Tab2"
              onSelectTab={handleBottomTab}
              caretakers={patient?.caretakers ?? []}
              patientName={resolveFirstName(patient) || 'Patient'}
            />

            <DashboardTopBar
              onMenuPress={() => setDrawerOpen(true)}
              onBrandPress={() =>
                navigation.navigate('Home', {scrollToTopAt: Date.now()})
              }
            />
          </View>
        </ScreenTransitionEntry>
      </DrawerScaleContainer>

      <AnimatedPopupModal
        visible={manualModalVisible}
        onRequestClose={() => setManualModalVisible(false)}
        onBackdropPress={() => setManualModalVisible(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : 'height'}>
          <View style={styles.modalCard}>
            <View style={styles.modalHeader}>
              <Text style={styles.modalTitle}>Log Watch Reading</Text>
              <TouchableOpacity
                onPress={() => setManualModalVisible(false)}
                style={styles.modalClose}>
                <X size={18} color={colors.black} />
              </TouchableOpacity>
            </View>
            <Text style={styles.modalHint}>
              Enter the latest reading shown on your{' '}
              {selectedBrandObj.companionApp} app.
            </Text>
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              placeholder="Heart Rate (BPM), e.g. 78"
              placeholderTextColor={colors.textMuted}
              value={manualBpm}
              onChangeText={setManualBpm}
            />
            <TextInput
              style={styles.modalInput}
              keyboardType="numeric"
              placeholder="Blood Oxygen (SpO₂ %), e.g. 98"
              placeholderTextColor={colors.textMuted}
              value={manualSpo2}
              onChangeText={setManualSpo2}
            />
            {manualError ? (
              <Text style={styles.modalError}>{manualError}</Text>
            ) : null}
            <TouchableOpacity
              onPress={handleSaveManualReading}
              style={styles.modalSaveBtn}>
              <Text style={styles.modalSaveText}>Save Reading</Text>
            </TouchableOpacity>
          </View>
        </KeyboardAvoidingView>
      </AnimatedPopupModal>

      <SideDrawer
        visible={drawerOpen}
        role={session?.role === 'caretaker' ? 'caretaker' : 'patient'}
        onClose={() => setDrawerOpen(false)}
        onNavigate={(dest: DrawerDestination) => navigation.navigate(dest)}
        onSignOut={handleSignOut}
      />
    </View>
  );
}

const createStyles = (colors: ThemeColors, isDark: boolean) => StyleSheet.create({
  root: {flex: 1, backgroundColor: colors.white},
  safeArea: {flex: 1},
  scroll: {flex: 1},
  scrollContent: {
    paddingHorizontal: SPACING.xl,
  },
  backToDashPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'flex-start',
    paddingVertical: 6,
    paddingHorizontal: SPACING.md,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
    marginBottom: SPACING.md,
  },
  backToDashText: {
    ...TYPOGRAPHY.label,
    fontFamily: FONT_FAMILIES.title,
    color: colors.black,
  },
  pageTitle: {
    ...TYPOGRAPHY.heroTitle,
    fontSize: 28,
    lineHeight: 34,
    color: colors.black,
  },
  pageSubtitle: {
    ...TYPOGRAPHY.caption,
    color: colors.textSecondary,
    marginTop: 4,
    marginBottom: SPACING.lg,
  },
  hcPromptCard: {
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    gap: 8,
  },
  hcPromptHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hcPromptTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15.5,
    color: colors.black,
  },
  hcPromptBody: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12.5,
    lineHeight: 18,
    color: colors.textSecondary,
  },
  hcPrimaryBtn: {
    marginTop: 4,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: colors.ctaBg,
    alignItems: 'center',
    justifyContent: 'center',
  },
  hcPrimaryBtnText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13.5,
    color: colors.ctaText,
  },
  darkVitalsCard: {
    backgroundColor: isDark ? colors.wearableCardBg : '#1C1E22',
    borderRadius: RADII.squircle,
    padding: SPACING.lg,
    marginBottom: SPACING.md,
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? colors.cardBorderSubtle : 'transparent',
  },
  darkSpo2Card: {
    backgroundColor: isDark ? colors.wearableCardBg : '#1C1E22',
    borderRadius: RADII.squircle,
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
    borderWidth: isDark ? 1 : 0,
    borderColor: isDark ? colors.cardBorderSubtle : 'transparent',
  },
  darkCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: SPACING.sm,
  },
  darkTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  darkCardTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 16,
    color: isDark ? colors.textPrimary : '#FFFFFF',
  },
  statusDotPill: {
    borderWidth: 1,
    borderRadius: RADII.full,
    paddingHorizontal: 10,
    paddingVertical: 3,
    backgroundColor: 'rgba(255,255,255,0.06)',
  },
  statusDotText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 10.5,
  },
  hrHeroRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 6,
    marginBottom: 4,
  },
  hrBigValue: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 42,
    lineHeight: 48,
    color: isDark ? colors.textPrimary : '#FFFFFF',
  },
  hrBigUnit: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15,
    color: colors.wearablePink,
  },
  syncMiniPill: {
    marginLeft: 'auto',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: 'rgba(168,207,240,0.14)',
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: RADII.full,
  },
  syncMiniText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11,
    color: isDark ? colors.wearableBlue : '#A8CFF0',
  },
  svgContainer: {
    marginTop: 4,
    alignItems: 'center',
  },
  staleDateBanner: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11,
    color: isDark ? colors.wearableBlue : '#A8CFF0',
    marginBottom: 4,
    alignSelf: 'flex-start',
  },
  emptyGraphWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: SPACING.xl,
    gap: 8,
  },
  emptyGraphTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    color: isDark ? colors.textPrimary : '#FFFFFF',
  },
  emptyGraphSub: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    lineHeight: 17,
    color: 'rgba(255,255,255,0.6)',
    textAlign: 'center',
  },
  spo2BodyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: SPACING.lg,
    marginTop: 4,
  },
  spo2BigValue: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 46,
    lineHeight: 52,
    color: isDark ? colors.textPrimary : '#FFFFFF',
  },
  spo2Meta: {flex: 1},
  spo2MetaTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    color: isDark ? colors.textPrimary : '#FFFFFF',
  },
  spo2MetaSub: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    color: 'rgba(255,255,255,0.62)',
    marginTop: 3,
  },
  sectionHeading: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15,
    color: colors.black,
    marginBottom: SPACING.sm,
    marginTop: SPACING.xs,
  },
  brandScroll: {
    gap: 8,
    paddingBottom: SPACING.md,
  },
  brandChip: {
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: RADII.full,
    backgroundColor: colors.tonalNeutral,
  },
  brandChipActive: {
    backgroundColor: isDark ? colors.primaryAccent : colors.black,
  },
  brandChipText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12.5,
    color: colors.textPrimary,
  },
  brandChipTextActive: {
    color: isDark ? '#1A1D21' : '#FFFFFF',
  },
  connectCard: {
    padding: SPACING.lg,
    marginBottom: SPACING.xl,
  },
  connectHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 6,
  },
  connectTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 15.5,
    color: colors.black,
    flex: 1,
  },
  connectStatus: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: colors.textSecondary,
    lineHeight: 18,
    marginBottom: SPACING.md,
  },
  connectedBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: SPACING.md,
  },
  connectedBadgeText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: isDark ? colors.wearableGreen : '#1E8E4E',
  },
  connectActions: {
    flexDirection: 'row',
    gap: 10,
  },
  primaryActionBtn: {
    flex: 1,
    height: 44,
    borderRadius: RADII.full,
    backgroundColor: isDark ? colors.ctaBg : colors.black,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryActionText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13,
    color: isDark ? colors.ctaText : colors.white,
  },
  manualBtn: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: RADII.full,
    backgroundColor: colors.white,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  manualBtnText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12.5,
    color: colors.black,
  },
  manageHcRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 12,
    alignSelf: 'flex-start',
  },
  manageHcText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11.5,
    color: colors.textSecondary,
    textDecorationLine: 'underline',
  },
  alertList: {gap: 8},
  alertCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: colors.warmAlert,
    borderRadius: RADII.lg,
    padding: 12,
  },
  alertCardCritical: {
    backgroundColor: colors.emergencyRedSoft,
  },
  alertCardBody: {flex: 1},
  alertCardTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 13.5,
    color: colors.black,
  },
  alertCardMeta: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 11,
    color: colors.textSecondary,
    marginTop: 2,
  },
  modalCard: {
    backgroundColor: colors.white,
    borderRadius: RADII.squircle,
    padding: SPACING.xl,
    gap: 10,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  modalTitle: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 18,
    color: colors.black,
  },
  modalClose: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: colors.tonalNeutral,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalHint: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: colors.textSecondary,
  },
  modalInput: {
    height: 46,
    borderRadius: RADII.md,
    backgroundColor: colors.tonalNeutral,
    paddingHorizontal: 14,
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14,
    color: colors.black,
  },
  modalError: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 12,
    color: colors.emergencyRed,
  },
  modalSaveBtn: {
    height: 48,
    borderRadius: RADII.full,
    backgroundColor: colors.primaryAccent,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  modalSaveText: {
    fontFamily: FONT_FAMILIES.title,
    fontSize: 14.5,
    color: isDark ? '#1A1D21' : colors.black,
  },
});

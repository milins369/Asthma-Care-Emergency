import {getAiBackendBaseUrl} from '../config/aiBackendConfig';
import {isValidPatientUid} from '../utils/validation';

const CHAT_TIMEOUT_MS = 95_000;
const VOICE_TIMEOUT_MS = 65_000;
const HEALTH_TIMEOUT_MS = 6_000;

export interface AiChatResponse {
  answer: string;
  patient_id: string;
  tool_calls: number;
  answer_status: string;
  analytics_logged: boolean;
  model?: string;
}

export interface VoicePromptAudio {
  lang: 'en' | 'hi' | string;
  text: string;
  audio_base64: string;
}

export interface VoiceTurnResponse {
  session_id: string;
  step: string;
  language: 'en' | 'hi' | null;
  transcript?: string;
  prompts: VoicePromptAudio[];
  is_final: boolean;
  auto_end_after_sec: number | null;
  extracted_data?: Record<string, unknown>;
}

export interface VoiceStartResponse {
  session_id: string;
  step: string;
  language: null;
  prompts: VoicePromptAudio[];
  is_final: boolean;
  auto_end_after_sec: number | null;
}

export interface DailyActivityStatusApiResponse {
  saved: boolean;
  duplicate?: boolean;
  activity_id?: string;
  activity_type: 'MEDICATION_DAILY_STATUS' | 'BREATHWORK_DAILY_STATUS';
  completed: boolean;
  date: string;
  message?: string;
}

function assertSixDigitPatientId(patientId: string): string {
  const trimmed = patientId.trim();
  if (!isValidPatientUid(trimmed)) {
    throw new Error(
      'Patient 6-digit ID is not ready yet. Please sign in again and retry.',
    );
  }
  return trimmed;
}

async function fetchWithTimeout(
  url: string,
  options: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Request timed out. Please check the Aerion AI server.');
    }
    throw new Error(
      'Unable to reach the Aerion AI server. Check your network or server URL.',
    );
  } finally {
    clearTimeout(timer);
  }
}

async function readErrorDetail(res: Response, fallback: string): Promise<string> {
  try {
    const body = (await res.json()) as {detail?: string; error?: string};
    return body.detail || body.error || fallback;
  } catch {
    return fallback;
  }
}

export async function checkAiBackendHealth(): Promise<boolean> {
  const baseUrl = await getAiBackendBaseUrl();
  try {
    const res = await fetchWithTimeout(
      `${baseUrl}/health`,
      {method: 'GET'},
      HEALTH_TIMEOUT_MS,
    );
    return res.ok;
  } catch {
    return false;
  }
}

export async function askFaqChatbot(input: {
  patientId: string;
  question: string;
  logQuestions?: boolean;
}): Promise<AiChatResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const question = input.question.trim();
  if (!question) {
    throw new Error('Please type an asthma-related question.');
  }

  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/chat`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        patient_id,
        question,
        log_questions: input.logQuestions ?? true,
      }),
    },
    CHAT_TIMEOUT_MS,
  );

  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'FAQ assistant could not answer right now.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as AiChatResponse;
}

export async function startVoiceSession(input: {
  patientId: string;
  tickedItemsByLang?: {en: string[]; hi: string[]};
}): Promise<VoiceStartResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/voice/start`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        patient_id,
        ...(input.tickedItemsByLang
          ? {ticked_items_by_lang: input.tickedItemsByLang}
          : {}),
      }),
    },
    VOICE_TIMEOUT_MS,
  );

  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Could not start AI Voice Call session.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as VoiceStartResponse;
}

export async function sendVoiceTurn(input: {
  sessionId: string;
  patientId: string;
  wavPath: string;
}): Promise<VoiceTurnResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();

  const normalizedUri = input.wavPath.startsWith('file://')
    ? input.wavPath
    : `file://${input.wavPath}`;

  const formData = new FormData();
  formData.append('patient_id', patient_id);
  formData.append('audio', {
    uri: normalizedUri,
    type: 'audio/wav',
    name: 'turn.wav',
  } as unknown as Blob);

  const res = await fetchWithTimeout(
    `${baseUrl}/voice/${encodeURIComponent(input.sessionId)}/turn`,
    {
      method: 'POST',
      body: formData,
    },
    VOICE_TIMEOUT_MS,
  );

  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Voice turn processing failed.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as VoiceTurnResponse;
}

export async function abandonVoiceSession(input: {
  sessionId: string;
  patientId: string;
  reason?: string;
  wavPath?: string;
}): Promise<{saved: boolean; partial_audio_saved: boolean}> {
  if (!input.sessionId) {
    return {saved: false, partial_audio_saved: false};
  }
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const formData = new FormData();
  formData.append('patient_id', patient_id);
  formData.append('reason', input.reason || 'user_exit');
  if (input.wavPath && input.wavPath.trim()) {
    const normalizedUri = input.wavPath.startsWith('file://')
      ? input.wavPath
      : `file://${input.wavPath}`;
    formData.append('audio', {
      uri: normalizedUri,
      type: 'audio/wav',
      name: 'partial.wav',
    } as unknown as Blob);
  }

  const res = await fetchWithTimeout(
    `${baseUrl}/voice/${encodeURIComponent(input.sessionId)}/abandon`,
    {
      method: 'POST',
      body: formData,
    },
    VOICE_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Could not save incomplete voice recording.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as {saved: boolean; partial_audio_saved: boolean};
}

export interface WearableAlertApiResponse {
  success: boolean;
  patient_id: string;
  device: string;
  alerts_detected: number;
  events_published: number;
  events: Array<Record<string, unknown>>;
  publish_errors: string[];
}

export async function sendWearableAlertReading(input: {
  patientId: string;
  device: string;
  deviceModel?: string;
  bpm?: number | null;
  spo2?: number | null;
  timestamp?: string;
}): Promise<WearableAlertApiResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/wearable/readings`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        patient_id,
        device: input.device,
        device_model: input.deviceModel ?? '',
        bpm: input.bpm ?? null,
        spo2: input.spo2 ?? null,
        timestamp: input.timestamp ?? new Date().toISOString(),
      }),
    },
    HEALTH_TIMEOUT_MS + 6000,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Failed to send wearable alert to server.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as WearableAlertApiResponse;
}

export async function recordMedicationAdherenceApi(input: {
  id: string;
  patientId: string;
  medicationId: string;
  medicationName: string;
  dosageType?: string;
  scheduledTime?: string;
  scheduledDate?: string;
  action: 'taken' | 'missed' | 'snoozed';
  onTime: boolean;
  delayMinutes?: number;
  completedAt: string;
  source?: string;
}): Promise<{saved: boolean; eventbridge_called: boolean}> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/medications/adherence`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        id: input.id,
        patient_id,
        medication_id: input.medicationId,
        medication_name: input.medicationName,
        dosage_type: input.dosageType ?? '',
        scheduled_time: input.scheduledTime ?? '',
        scheduled_date: input.scheduledDate ?? '',
        action: input.action,
        on_time: input.onTime,
        delay_minutes: input.delayMinutes ?? null,
        completed_at: input.completedAt,
        source: input.source ?? 'app',
      }),
    },
    HEALTH_TIMEOUT_MS + 4000,
  );
  if (!res.ok) {
    throw new Error('Could not sync medication adherence.');
  }
  return (await res.json()) as {saved: boolean; eventbridge_called: boolean};
}

export async function saveDailyActivityStatusApi(input: {
  patientId: string;
  activityType: 'MEDICATION_DAILY_STATUS' | 'BREATHWORK_DAILY_STATUS';
  date: string;
  completed: boolean;
}): Promise<DailyActivityStatusApiResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();

  const res = await fetchWithTimeout(
    `${baseUrl}/activities/daily-status`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        patient_id,
        activity_type: input.activityType,
        date: input.date,
        completed: input.completed,
      }),
    },
    HEALTH_TIMEOUT_MS + 4000,
  );

  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Could not save daily activity status.',
    );
    throw new Error(detail);
  }

  return (await res.json()) as DailyActivityStatusApiResponse;
}

export interface VoiceQuotaResponse {
  patient_id: string;
  date: string;
  used: number;
  limit: number;
  remaining: number;
  allowed: boolean;
}

export async function getVoiceQuotaApi(
  patientId: string,
): Promise<VoiceQuotaResponse> {
  const patient_id = assertSixDigitPatientId(patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/voice/quota/${encodeURIComponent(patient_id)}`,
    {method: 'GET', headers: {Accept: 'application/json'}},
    HEALTH_TIMEOUT_MS,
  );
  if (!res.ok) {
    throw new Error('Could not check voice session availability.');
  }
  return (await res.json()) as VoiceQuotaResponse;
}

export interface AiReportRecordedStats {
  chatbot_questions_count: number;
  voice_sessions_count: number;
  wearable_alerts_count: number;
  include_watch_section?: boolean;
  breathwork_completed_today: boolean;
  all_medications_on_time: boolean;
  medications_completed_count: number;
  medications_total_count: number;
  aqi_readings_count: number;
  activities_table_ok: boolean;
  wearable_table_ok: boolean;
}

export interface AiReportContent {
  greeting_and_celebration: string;
  overall_summary: string;
  triggers_snapshot: string;
  medication_adherence: string;
  breathwork_activity: string;
  chatbot_questions_summary: string;
  voice_checkin_summary: string;
  vitals_and_thresholds: string;
  aqi_exposure: string;
  positive_achievements: string[];
  gentle_opportunities: string[];
  lifestyle_suggestions: string[];
  motivation_message: string;
  recorded_stats?: AiReportRecordedStats;
}

export interface AiReportApiResponse {
  has_report: boolean;
  already_generated_within_24h?: boolean;
  patient_id: string;
  language?: 'en' | 'hi';
  generated_at: string | null;
  next_available_at: string | null;
  cooldown_active: boolean;
  remaining_seconds: number;
  model_used?: string;
  report: AiReportContent | null;
  reports?: {en: AiReportContent; hi: AiReportContent};
}

export async function getLatestReportApi(
  patientId: string,
): Promise<AiReportApiResponse> {
  const patient_id = assertSixDigitPatientId(patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/report/${encodeURIComponent(patient_id)}`,
    {method: 'GET', headers: {Accept: 'application/json'}},
    HEALTH_TIMEOUT_MS + 4000,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(res, 'Could not load your report.');
    throw new Error(detail);
  }
  return (await res.json()) as AiReportApiResponse;
}

export async function ensureHindiReportApi(input: {
  patientId: string;
  patientName?: string;
  isCaregiver?: boolean;
}): Promise<AiReportApiResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const qs = `patient_name=${encodeURIComponent(input.patientName ?? '')}&is_caregiver=${input.isCaregiver ? 'true' : 'false'}`;
  const res = await fetchWithTimeout(
    `${baseUrl}/report/ensure-hindi/${encodeURIComponent(patient_id)}?${qs}`,
    {
      method: 'POST',
      headers: {Accept: 'application/json'},
    },
    25_000,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Could not prepare the Hindi report right now.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as AiReportApiResponse;
}

export async function generateReportApi(input: {
  patientId: string;
  language: 'en' | 'hi';
  patientName?: string;
  isCaregiver?: boolean;
  wearableConnectedIn24h?: boolean;
  triggers: string[];
  medications: Array<{
    id: string;
    name: string;
    dosageType: string;
    time: string;
    isEnabled: boolean;
  }>;
  localAdherence: Array<{
    medicationName: string;
    dosageType: string;
    scheduledTime: string;
    action: string;
    onTime: boolean;
    completedAt: string;
  }>;
  breathworkCompletedToday: boolean;
  breathworkSessions24h: Array<{
    completedAt: string;
    durationMinutes: number;
    language: string;
    mode: string;
  }>;
  aqiReadings: Array<{
    timestamp: string;
    aqi: number;
    category: string;
    city: string;
    state?: string;
  }>;
}): Promise<AiReportApiResponse> {
  const patient_id = assertSixDigitPatientId(input.patientId);
  const baseUrl = await getAiBackendBaseUrl();
  const res = await fetchWithTimeout(
    `${baseUrl}/report/generate`,
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Accept: 'application/json',
      },
      body: JSON.stringify({
        patient_id,
        language: input.language,
        patient_name: input.patientName ?? '',
        is_caregiver: Boolean(input.isCaregiver),
        wearable_connected_in_24h: Boolean(input.wearableConnectedIn24h),
        triggers: input.triggers,
        medications: input.medications.map(m => ({
          id: m.id,
          name: m.name,
          dosage_type: m.dosageType,
          time: m.time,
          is_enabled: m.isEnabled,
        })),
        local_adherence: input.localAdherence.map(a => ({
          medication_name: a.medicationName,
          dosage_type: a.dosageType,
          scheduled_time: a.scheduledTime,
          action: a.action,
          on_time: a.onTime,
          completed_at: a.completedAt,
        })),
        breathwork_completed_today: input.breathworkCompletedToday,
        breathwork_sessions_24h: input.breathworkSessions24h,
        aqi_readings: input.aqiReadings,
      }),
    },
    CHAT_TIMEOUT_MS,
  );
  if (!res.ok) {
    const detail = await readErrorDetail(
      res,
      'Could not prepare your wellness report right now.',
    );
    throw new Error(detail);
  }
  return (await res.json()) as AiReportApiResponse;
}

export async function cancelVoiceSession(sessionId: string): Promise<void> {
  if (!sessionId) {
    return;
  }
  try {
    const baseUrl = await getAiBackendBaseUrl();
    await fetchWithTimeout(
      `${baseUrl}/voice/${encodeURIComponent(sessionId)}`,
      {method: 'DELETE'},
      HEALTH_TIMEOUT_MS,
    );
  } catch {
    // Best-effort cleanup when hanging up early
  }
}

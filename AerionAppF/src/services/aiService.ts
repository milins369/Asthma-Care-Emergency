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

import {
  DeviceEventEmitter,
  NativeModules,
  Platform,
  TurboModuleRegistry,
} from 'react-native';

export interface VoiceRecordingResult {
  wavPath: string;
  durationMs: number;
  cancelled: boolean;
}

export interface AudioLevelEvent {
  rms: number;
  speechDetected: boolean;
}

interface NativeAerionAudioSpec {
  hasMicrophonePermission(): Promise<boolean>;
  requestMicrophonePermission(): Promise<boolean>;
  setSpeakerOn(enabled: boolean): Promise<boolean>;
  setMuted(muted: boolean): Promise<boolean>;
  startRecording(
    maxSeconds: number,
    silenceThreshold: number,
    silenceDurationSeconds: number,
  ): Promise<VoiceRecordingResult>;
  stopRecording(): Promise<boolean>;
  cancelRecording(): Promise<boolean>;
  playAudioBase64(base64Wav: string): Promise<boolean>;
  playRawAudio?(rawName: string): Promise<boolean>;
  stopPlayback(): Promise<boolean>;
  deleteTempFile(path: string): Promise<boolean>;
  addListener?(eventName: string): void;
  removeListeners?(count: number): void;
}

function getNativeAudioModule(): NativeAerionAudioSpec | null {
  if (Platform.OS !== 'android') {
    return null;
  }
  if (typeof process !== 'undefined' && Boolean(process.env?.JEST_WORKER_ID)) {
    return null;
  }
  try {
    const turboProxy = (globalThis as {__turboModuleProxy?: unknown})
      .__turboModuleProxy;
    const mod =
      turboProxy != null
        ? (TurboModuleRegistry.get('AerionAudio') ?? NativeModules?.AerionAudio)
        : NativeModules?.AerionAudio;
    if (mod && typeof mod.startRecording === 'function') {
      return mod as NativeAerionAudioSpec;
    }
    return null;
  } catch {
    return null;
  }
}

export async function requestMicrophoneAccess(): Promise<boolean> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return false;
  }
  return mod.requestMicrophonePermission();
}

export async function setSpeakerphoneEnabled(enabled: boolean): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return;
  }
  await mod.setSpeakerOn(enabled);
}

export async function setMicrophoneMuted(muted: boolean): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return;
  }
  await mod.setMuted(muted);
}

export async function recordVoiceTurn(options?: {
  maxSeconds?: number;
  silenceThreshold?: number;
  silenceDurationSeconds?: number;
}): Promise<VoiceRecordingResult> {
  const mod = getNativeAudioModule();
  if (!mod) {
    throw new Error(
      'Native microphone module is unavailable on this platform.',
    );
  }
  return mod.startRecording(
    options?.maxSeconds ?? 45,
    options?.silenceThreshold ?? 0.015,
    options?.silenceDurationSeconds ?? 2.5,
  );
}

export async function cancelActiveRecording(): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return;
  }
  await mod.cancelRecording().catch(() => {});
}

export async function stopActiveRecording(): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return;
  }
  await mod.stopRecording().catch(() => {});
}

export async function playBase64Wav(base64Wav: string): Promise<boolean> {
  const mod = getNativeAudioModule();
  if (!mod || !base64Wav) {
    return false;
  }
  return mod.playAudioBase64(base64Wav);
}

export async function playRawAudioCue(rawName: string): Promise<boolean> {
  const mod = getNativeAudioModule();
  if (!mod || typeof mod.playRawAudio !== 'function' || !rawName) {
    return false;
  }
  return mod.playRawAudio(rawName);
}

export async function stopAudioPlayback(): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod) {
    return;
  }
  await mod.stopPlayback().catch(() => {});
}

export async function cleanupTempAudioFile(path: string): Promise<void> {
  const mod = getNativeAudioModule();
  if (!mod || !path) {
    return;
  }
  await mod.deleteTempFile(path).catch(() => {});
}

export function subscribeToAudioLevel(
  listener: (event: AudioLevelEvent) => void,
): () => void {
  const sub = DeviceEventEmitter.addListener('AerionAudioLevel', listener);
  return () => {
    sub.remove();
  };
}

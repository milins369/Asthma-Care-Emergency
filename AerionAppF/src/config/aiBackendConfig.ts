import AsyncStorage from '@react-native-async-storage/async-storage';

const STORAGE_AI_BACKEND_URL_KEY = '@aerion/ai_backend_url_v1';

/**
 * Default URL for the `aerion_ai_api.py` FastAPI server.
 * Exposed via Cloudflare Tunnel (`https://*.trycloudflare.com`) so any Android
 * phone on Wi-Fi, 4G, or 5G can reach it without hardcoding API keys in the APK.
 * Can also be overridden in-app from FAQs -> "..." -> AI Backend Server URL
 * or the Voice Call settings button.
 */
export const DEFAULT_AI_BACKEND_URL =
  'https://cfr-city-las-acoustic.trycloudflare.com';

const STALE_DEFAULT_URLS = new Set([
  'http://10.0.2.2:8020',
  'https://nuclear-jason-farming-norman.trycloudflare.com',
  'https://fool-evident-suppose-miniature.trycloudflare.com',
  'https://seller-aim-raises-relates.trycloudflare.com',
  'https://luther-flowers-natural-sake.trycloudflare.com',
]);

function normalizeBaseUrl(raw: string): string {
  return raw.trim().replace(/\/+$/, '');
}

export async function getAiBackendBaseUrl(): Promise<string> {
  try {
    const saved = await AsyncStorage.getItem(STORAGE_AI_BACKEND_URL_KEY);
    if (saved && saved.trim()) {
      const normalized = normalizeBaseUrl(saved);
      // Automatically upgrade phones that may have saved an earlier default URL
      if (!STALE_DEFAULT_URLS.has(normalized)) {
        return normalized;
      }
    }
  } catch {
    // Fallback to default
  }
  return DEFAULT_AI_BACKEND_URL;
}

export async function setAiBackendBaseUrl(url: string): Promise<string> {
  const normalized = normalizeBaseUrl(url);
  if (!/^https?:\/\/\S+$/i.test(normalized)) {
    throw new Error('Enter a valid URL starting with http:// or https://');
  }
  await AsyncStorage.setItem(STORAGE_AI_BACKEND_URL_KEY, normalized);
  return normalized;
}

export interface AqiProxyConfig {
  /**
   * Public HTTPS URL of your WAQI server proxy (for example, your free Cloudflare Worker
   * `https://aerion-aqi-proxy.<your-subdomain>.workers.dev` or Firebase Function URL).
   * Keep `WAQI_API_TOKEN` strictly on the server (Cloudflare Worker Secret / Firebase Secret Manager) —
   * NEVER put the WAQI token in this file, `firebaseConfig.ts`, or the React Native bundle.
   */
  baseUrl: string;
}

export const AQI_PROXY_CONFIG: AqiProxyConfig = {
  baseUrl: 'https://aerion-aqi-proxy.aerion-live-2026.workers.dev',
};

export function isAqiProxyConfigured(
  config: AqiProxyConfig = AQI_PROXY_CONFIG,
): boolean {
  const trimmed = config.baseUrl.trim();
  return Boolean(
    trimmed.startsWith('https://') &&
      !trimmed.includes('YOUR_REGION') &&
      !trimmed.includes('YOUR_PROJECT_ID') &&
      !trimmed.includes('YOUR_'),
  );
}

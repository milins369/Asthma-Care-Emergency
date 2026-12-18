import {AQI_PROXY_CONFIG, isAqiProxyConfigured} from '../config/aqiProxyConfig';
import type {Caretaker, PatientProfile} from '../types/models';

const AUTH_REQUEST_TIMEOUT_MS = 10_000;

interface WorkerJsonResponse {
  ok?: boolean;
  available?: boolean;
  resetToken?: string;
  patient?: PatientProfile;
  caretaker?: Caretaker;
  error?: string;
}

async function postWorkerAuthJson(
  path: string,
  body: Record<string, unknown>,
  bearerToken?: string,
): Promise<WorkerJsonResponse> {
  if (!isAqiProxyConfigured()) {
    throw new Error(
      'Verification server URL is not configured in src/config/aqiProxyConfig.ts.',
    );
  }
  const baseUrl = AQI_PROXY_CONFIG.baseUrl.trim().replace(/\/+$/, '');
  if (!baseUrl.startsWith('https://')) {
    throw new Error('Only HTTPS verification endpoints are permitted.');
  }

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), AUTH_REQUEST_TIMEOUT_MS);

  try {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    };
    if (bearerToken) {
      headers.Authorization = `Bearer ${bearerToken}`;
    }

    const res = await fetch(`${baseUrl}${path}`, {
      method: 'POST',
      signal: controller.signal,
      headers,
      body: JSON.stringify(body),
    });

    let payload: WorkerJsonResponse = {};
    try {
      payload = (await res.json()) as WorkerJsonResponse;
    } catch {
      payload = {};
    }

    if (!res.ok) {
      throw new Error(
        payload.error || 'Server verification request failed. Please try again.',
      );
    }
    return payload;
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Verification server timed out. Please try again.');
    }
    if (err instanceof Error && err.message) {
      throw err;
    }
    throw new Error('Unable to reach server. Check your internet connection.');
  } finally {
    clearTimeout(timer);
  }
}

export async function checkPhoneAvailableOnServer(
  phone: string,
): Promise<boolean> {
  const res = await postWorkerAuthJson('/auth/check-phone', {phone});
  return Boolean(res.available);
}

export async function checkLinkCodeAvailableOnServer(
  code: string,
): Promise<boolean> {
  const res = await postWorkerAuthJson('/auth/check-link-code', {code});
  return Boolean(res.available);
}

export async function caretakerLoginOnServer(input: {
  email: string;
  phone: string;
  linkCode: string;
}): Promise<{patient: PatientProfile; caretaker: Caretaker}> {
  const res = await postWorkerAuthJson('/auth/caretaker-login', {
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    linkCode: input.linkCode.trim(),
  });
  if (!res.patient || !res.caretaker) {
    throw new Error('Caretaker login response was incomplete.');
  }
  return {patient: res.patient, caretaker: res.caretaker};
}

export async function verifyForgotPasswordIdentityOnServer(input: {
  email: string;
  phone: string;
  dob: string;
}): Promise<{resetToken: string}> {
  const res = await postWorkerAuthJson('/auth/forgot-password/verify', {
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    dob: input.dob.trim(),
  });
  if (!res.resetToken) {
    throw new Error('Verification token missing.');
  }
  return {resetToken: res.resetToken};
}

export async function resetForgottenPasswordOnServer(input: {
  email: string;
  phone: string;
  dob: string;
  newPassword: string;
  resetToken: string;
}): Promise<void> {
  await postWorkerAuthJson('/auth/forgot-password/reset', {
    email: input.email.trim().toLowerCase(),
    phone: input.phone.trim(),
    dob: input.dob.trim(),
    newPassword: input.newPassword,
    resetToken: input.resetToken,
  });
}

export async function updateAuthEmailOnServer(input: {
  idToken: string;
  newEmail: string;
}): Promise<void> {
  await postWorkerAuthJson(
    '/auth/update-email',
    {
      newEmail: input.newEmail.trim().toLowerCase(),
    },
    input.idToken,
  );
}

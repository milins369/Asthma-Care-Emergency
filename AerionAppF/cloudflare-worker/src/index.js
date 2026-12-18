/* global Response, crypto, TextEncoder, TextDecoder, atob, btoa */

const WAQI_FEED_BASE = 'https://api.waqi.info/feed';
const GOOGLE_TOKEN_ENDPOINT = 'https://oauth2.googleapis.com/token';
const IDENTITY_TOOLKIT_BASE =
  'https://identitytoolkit.googleapis.com/v1/projects';
const FIRESTORE_API_BASE = 'https://firestore.googleapis.com/v1/projects';

const UPSTREAM_TIMEOUT_MS = 10000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;
const RESET_RATE_LIMIT_MAX_REQUESTS = 10;
const RESET_TOKEN_TTL_MS = 10 * 60 * 1000;

// Ephemeral in-memory isolate rate limiters (never persist WAQI AQI or raw GPS)
const requestBuckets = new Map();
const resetBuckets = new Map();
let cachedGoogleToken = null; // { accessToken, expiresAtMs, projectId }

function jsonResponse(body, status) {
  return new Response(JSON.stringify(body), {
    status,
    headers: {
      'Content-Type': 'application/json; charset=utf-8',
      'Cache-Control': 'no-store, no-cache, must-revalidate, private',
    },
  });
}

function checkRateLimitBucket(bucketMap, clientKey, maxRequests) {
  const now = Date.now();
  const current = bucketMap.get(clientKey);
  if (!current || current.resetAt <= now) {
    bucketMap.set(clientKey, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }
  if (current.count >= maxRequests) {
    return false;
  }
  current.count += 1;
  return true;
}

function getClientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    (request.headers.get('x-forwarded-for') || '').split(',')[0].trim() ||
    'unknown'
  );
}

async function fetchWithTimeout(url, options = {}) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);
  try {
    return await fetch(url, {
      ...options,
      signal: controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

function isValidEmail(email) {
  if (typeof email !== 'string') {
    return false;
  }
  const trimmed = email.trim().toLowerCase();
  return trimmed.length <= 254 && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed);
}

function normalizePhoneDigits(phone) {
  if (typeof phone !== 'string') {
    return '';
  }
  return phone.replace(/[^\d]/g, '');
}

function isValidPhoneDigits(digits) {
  return digits.length >= 7 && digits.length <= 15;
}

function isValidIsoDob(dob) {
  return typeof dob === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(dob.trim());
}

function normalizeDobToIso(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  const trimmed = raw.trim();
  const isoMatch = /^(\d{4})[-/](\d{1,2})[-/](\d{1,2})$/.exec(trimmed);
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(2, '0')}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return trimmed;
}

function stripWrappingQuotes(value) {
  return typeof value === 'string'
    ? value.trim().replace(/^["']|["']$/g, '').trim()
    : '';
}

function getHmacSecret(env) {
  return (
    stripWrappingQuotes(env?.AUTH_RESET_SECRET) ||
    stripWrappingQuotes(env?.OTP_HMAC_SECRET)
  );
}

// --- Binary / Crypto Helpers ---

function bytesToBase64Url(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i++) {
    binary += String.fromCharCode(bytes[i]);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

function base64UrlToBytes(b64u) {
  const normalized = b64u.replace(/-/g, '+').replace(/_/g, '/');
  const pad = normalized.length % 4;
  const padded = pad ? normalized + '='.repeat(4 - pad) : normalized;
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes;
}

function textToBase64Url(text) {
  return bytesToBase64Url(new TextEncoder().encode(text));
}

function base64UrlToText(b64u) {
  return new TextDecoder().decode(base64UrlToBytes(b64u));
}

function timingSafeEqualStr(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string' || a.length !== b.length) {
    return false;
  }
  let mismatch = 0;
  for (let i = 0; i < a.length; i++) {
    if (a.charCodeAt(i) !== b.charCodeAt(i)) {
      mismatch += 1;
    }
  }
  return mismatch === 0;
}

async function signHmac(payloadObj, secret) {
  const payloadB64 = textToBase64Url(JSON.stringify(payloadObj));
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign'],
  );
  const sig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)),
  );
  return `${payloadB64}.${bytesToBase64Url(sig)}`;
}

async function verifyHmac(token, secret) {
  if (typeof token !== 'string' || !token.includes('.')) {
    return null;
  }
  const parts = token.split('.');
  if (parts.length !== 2) {
    return null;
  }
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) {
    return null;
  }

  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    {name: 'HMAC', hash: 'SHA-256'},
    false,
    ['sign'],
  );
  const expectedSig = new Uint8Array(
    await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(payloadB64)),
  );
  const expectedB64 = bytesToBase64Url(expectedSig);
  if (!timingSafeEqualStr(expectedB64, sigB64)) {
    return null;
  }

  try {
    const parsed = JSON.parse(base64UrlToText(payloadB64));
    if (!parsed || typeof parsed.exp !== 'number' || parsed.exp <= Date.now()) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

// --- Firebase Admin REST Auth via Service Account ---

function parseServiceAccount(env) {
  const raw =
    typeof env?.FIREBASE_SERVICE_ACCOUNT_JSON === 'string'
      ? env.FIREBASE_SERVICE_ACCOUNT_JSON.trim()
      : '';
  if (!raw) {
    return {sa: null, reason: 'missing'};
  }
  try {
    const sa = JSON.parse(raw);
    if (
      typeof sa?.project_id === 'string' &&
      typeof sa?.client_email === 'string' &&
      typeof sa?.private_key === 'string'
    ) {
      return {sa, reason: 'ok'};
    }
    return {sa: null, reason: 'incomplete'};
  } catch {
    return {sa: null, reason: 'invalid_json'};
  }
}

function pemToArrayBuffer(pem) {
  const stripped = pem
    .replace(/-----BEGIN PRIVATE KEY-----/g, '')
    .replace(/-----END PRIVATE KEY-----/g, '')
    .replace(/\s+/g, '');
  const binary = atob(stripped);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) {
    bytes[i] = binary.charCodeAt(i);
  }
  return bytes.buffer;
}

async function getFirebaseAdminContext(env) {
  const parsed = parseServiceAccount(env);
  const sa = parsed.sa;
  if (!sa) {
    return null;
  }

  const nowMs = Date.now();
  if (
    cachedGoogleToken &&
    cachedGoogleToken.projectId === sa.project_id &&
    cachedGoogleToken.expiresAtMs > nowMs + 60_000
  ) {
    return cachedGoogleToken;
  }

  const nowSec = Math.floor(nowMs / 1000);
  const headerB64 = textToBase64Url(JSON.stringify({alg: 'RS256', typ: 'JWT'}));
  const claimB64 = textToBase64Url(
    JSON.stringify({
      iss: sa.client_email,
      scope: [
        'https://www.googleapis.com/auth/datastore',
        'https://www.googleapis.com/auth/identitytoolkit',
      ].join(' '),
      aud: GOOGLE_TOKEN_ENDPOINT,
      iat: nowSec,
      exp: nowSec + 3600,
    }),
  );
  const signingInput = `${headerB64}.${claimB64}`;

  const key = await crypto.subtle.importKey(
    'pkcs8',
    pemToArrayBuffer(sa.private_key),
    {name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256'},
    false,
    ['sign'],
  );
  const signature = new Uint8Array(
    await crypto.subtle.sign(
      'RSASSA-PKCS1-v1_5',
      key,
      new TextEncoder().encode(signingInput),
    ),
  );
  const assertion = `${signingInput}.${bytesToBase64Url(signature)}`;

  const res = await fetchWithTimeout(GOOGLE_TOKEN_ENDPOINT, {
    method: 'POST',
    headers: {'Content-Type': 'application/x-www-form-urlencoded'},
    body: `grant_type=${encodeURIComponent(
      'urn:ietf:params:oauth:grant-type:jwt-bearer',
    )}&assertion=${encodeURIComponent(assertion)}`,
  });
  if (!res.ok) {
    throw new Error('Unable to obtain Firebase Admin token.');
  }
  const tokenJson = await res.json();
  if (!tokenJson?.access_token) {
    throw new Error('Invalid Firebase Admin OAuth response.');
  }

  cachedGoogleToken = {
    accessToken: tokenJson.access_token,
    projectId: sa.project_id,
    expiresAtMs: nowMs + (Number(tokenJson.expires_in) || 3600) * 1000,
  };
  return cachedGoogleToken;
}

async function firestoreGetDoc(adminCtx, path) {
  const url = `${FIRESTORE_API_BASE}/${encodeURIComponent(
    adminCtx.projectId,
  )}/databases/(default)/documents/${path}`;
  const res = await fetchWithTimeout(url, {
    method: 'GET',
    headers: {
      Authorization: `Bearer ${adminCtx.accessToken}`,
      Accept: 'application/json',
    },
  });
  if (res.status === 404) {
    return null;
  }
  if (!res.ok) {
    throw new Error('Firestore lookup failed.');
  }
  return res.json();
}

async function firestoreRunFieldQuery(
  adminCtx,
  collectionId,
  fieldPath,
  op,
  value,
  limit = 1,
) {
  const url = `${FIRESTORE_API_BASE}/${encodeURIComponent(
    adminCtx.projectId,
  )}/databases/(default)/documents:runQuery`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminCtx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      structuredQuery: {
        from: [{collectionId}],
        where: {
          fieldFilter: {
            field: {fieldPath},
            op,
            value: {stringValue: value},
          },
        },
        limit,
      },
    }),
  });
  if (!res.ok) {
    throw new Error('Firestore query failed.');
  }
  const rows = await res.json();
  if (!Array.isArray(rows)) {
    return [];
  }
  return rows.filter(r => r && r.document).map(r => r.document);
}

function fromFirestoreValue(val) {
  if (!val || typeof val !== 'object') {
    return undefined;
  }
  if ('stringValue' in val) {
    return val.stringValue;
  }
  if ('booleanValue' in val) {
    return Boolean(val.booleanValue);
  }
  if ('integerValue' in val) {
    return Number(val.integerValue);
  }
  if ('doubleValue' in val) {
    return Number(val.doubleValue);
  }
  if ('nullValue' in val) {
    return null;
  }
  if ('timestampValue' in val) {
    return val.timestampValue;
  }
  if ('arrayValue' in val) {
    const items = Array.isArray(val.arrayValue?.values)
      ? val.arrayValue.values
      : [];
    return items.map(fromFirestoreValue);
  }
  if ('mapValue' in val) {
    const fields = val.mapValue?.fields || {};
    const out = {};
    for (const [k, v] of Object.entries(fields)) {
      out[k] = fromFirestoreValue(v);
    }
    return out;
  }
  return undefined;
}

function firestoreDocToPlainObject(doc) {
  const fields = doc?.fields || {};
  const obj = {};
  for (const [k, v] of Object.entries(fields)) {
    obj[k] = fromFirestoreValue(v);
  }
  if (typeof doc?.name === 'string') {
    const parts = doc.name.split('/');
    const docId = parts[parts.length - 1];
    if (docId && !obj.authUid) {
      obj.authUid = docId;
    }
  }
  return obj;
}

function readStringField(doc, key) {
  const f = doc?.fields?.[key];
  return typeof f?.stringValue === 'string' ? f.stringValue : '';
}

async function identityLookupByEmail(adminCtx, email) {
  const url = `${IDENTITY_TOOLKIT_BASE}/${encodeURIComponent(
    adminCtx.projectId,
  )}/accounts:lookup`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminCtx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({email: [email]}),
  });
  if (!res.ok) {
    throw new Error('Auth user lookup failed.');
  }
  const data = await res.json();
  return Array.isArray(data?.users) && data.users.length > 0
    ? data.users[0]
    : null;
}

async function identityLookupByIdToken(adminCtx, idToken) {
  const url = `${IDENTITY_TOOLKIT_BASE}/${encodeURIComponent(
    adminCtx.projectId,
  )}/accounts:lookup`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminCtx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({idToken}),
  });
  if (!res.ok) {
    return null;
  }
  const data = await res.json();
  return Array.isArray(data?.users) && data.users.length > 0
    ? data.users[0]
    : null;
}

async function identityUpdateAccount(adminCtx, payload) {
  const url = `${IDENTITY_TOOLKIT_BASE}/${encodeURIComponent(
    adminCtx.projectId,
  )}/accounts:update`;
  const res = await fetchWithTimeout(url, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${adminCtx.accessToken}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(payload),
  });
  if (!res.ok) {
    throw new Error('Unable to update account credentials.');
  }
  return res.json();
}

async function parseJsonBody(request) {
  const contentLen = Number(request.headers.get('content-length') || '0');
  if (Number.isFinite(contentLen) && contentLen > 16_384) {
    return null;
  }
  try {
    const raw = await request.text();
    if (raw.length > 16_384) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

async function verifyPatientIdentityWithDob(
  adminCtx,
  email,
  phoneDigits,
  dobIso,
) {
  const userRecord = await identityLookupByEmail(adminCtx, email);
  const authUid = userRecord?.localId;
  if (authUid) {
    const patientDoc = await firestoreGetDoc(adminCtx, `patients/${authUid}`);
    if (patientDoc) {
      const docEmail = readStringField(patientDoc, 'email')
        .trim()
        .toLowerCase();
      const docPhone =
        normalizePhoneDigits(readStringField(patientDoc, 'phoneNormalized')) ||
        normalizePhoneDigits(readStringField(patientDoc, 'phone'));
      const docDob = normalizeDobToIso(readStringField(patientDoc, 'dob'));

      if (
        (!docEmail || docEmail === email) &&
        docPhone &&
        docPhone === phoneDigits &&
        docDob &&
        docDob === dobIso
      ) {
        return {authUid, patientDoc};
      }
    }
  }
  return null;
}

// --- Auth & Account Route Handlers ---

function buildAdminUnavailableResponse(env, fallbackMsg) {
  const parsedSa = parseServiceAccount(env);
  if (
    parsedSa.reason === 'invalid_json' ||
    parsedSa.reason === 'incomplete'
  ) {
    return jsonResponse(
      {
        error:
          'FIREBASE_SERVICE_ACCOUNT_JSON secret is incomplete/malformed. Upload using Get-Content -Raw in PowerShell.',
      },
      503,
    );
  }
  return jsonResponse({error: fallbackMsg}, 503);
}

async function handleCheckPhone(request, env) {
  const body = await parseJsonBody(request);
  const phoneDigits = normalizePhoneDigits(body?.phone);
  if (!isValidPhoneDigits(phoneDigits)) {
    return jsonResponse({error: 'Enter a valid phone number.'}, 400);
  }

  const adminCtx = await getFirebaseAdminContext(env);
  if (!adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Phone database check is not yet configured on server.',
    );
  }

  const phoneIndex = await firestoreGetDoc(
    adminCtx,
    `patientPhones/${phoneDigits}`,
  );
  if (phoneIndex) {
    return jsonResponse({ok: true, available: false}, 200);
  }
  const byField = await firestoreRunFieldQuery(
    adminCtx,
    'patients',
    'phoneNormalized',
    'EQUAL',
    phoneDigits,
    1,
  );
  return jsonResponse({ok: true, available: byField.length === 0}, 200);
}

async function handleCheckLinkCode(request, env) {
  const body = await parseJsonBody(request);
  const code = typeof body?.code === 'string' ? body.code.trim() : '';
  if (code.length < 6 || code.length > 24 || /\s/.test(code)) {
    return jsonResponse({error: 'Invalid Patient Link Code.'}, 400);
  }

  const adminCtx = await getFirebaseAdminContext(env);
  if (!adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Link code database check is not yet configured on server.',
    );
  }

  const matches = await firestoreRunFieldQuery(
    adminCtx,
    'patients',
    'caregiverLinkCodes',
    'ARRAY_CONTAINS',
    code,
    1,
  );
  return jsonResponse({ok: true, available: matches.length === 0}, 200);
}

async function handleCaretakerLogin(request, env, clientIp) {
  const body = await parseJsonBody(request);
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phoneDigits = normalizePhoneDigits(body?.phone || '');
  const code = typeof body?.linkCode === 'string' ? body.linkCode.trim() : '';

  if (!isValidEmail(email) || !isValidPhoneDigits(phoneDigits) || code.length < 6) {
    return jsonResponse(
      {error: 'Enter valid phone number, email, and Patient Link Code.'},
      400,
    );
  }

  if (
    !checkRateLimitBucket(
      resetBuckets,
      `ct:${clientIp}:${email}`,
      RESET_RATE_LIMIT_MAX_REQUESTS * 2,
    )
  ) {
    return jsonResponse(
      {error: 'Too many login attempts. Please wait a few minutes.'},
      429,
    );
  }

  const adminCtx = await getFirebaseAdminContext(env);
  if (!adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Caretaker server verification is not configured yet.',
    );
  }

  let docs = await firestoreRunFieldQuery(
    adminCtx,
    'patients',
    'caregiverLinkCodes',
    'ARRAY_CONTAINS',
    code,
    5,
  );
  if (docs.length === 0 && /^\d{6}$/.test(code)) {
    docs = await firestoreRunFieldQuery(
      adminCtx,
      'patients',
      'patientUid',
      'EQUAL',
      code,
      2,
    );
  }

  if (docs.length === 0) {
    return jsonResponse(
      {error: 'No patient record found for this Patient Link Code.'},
      404,
    );
  }

  for (const docItem of docs) {
    const patient = firestoreDocToPlainObject(docItem);
    const caretakers = Array.isArray(patient.caretakers)
      ? patient.caretakers
      : [];
    const matchedCaretaker = caretakers.find(c => {
      if (!c || typeof c !== 'object') {
        return false;
      }
      const codeMatch = c.linkCode
        ? String(c.linkCode).trim() === code
        : Boolean(patient.patientUid && String(patient.patientUid) === code);
      if (!codeMatch) {
        return false;
      }
      const emailMatch =
        typeof c.email === 'string' && c.email.trim().toLowerCase() === email;
      const phoneMatch =
        normalizePhoneDigits(typeof c.phone === 'string' ? c.phone : '') ===
        phoneDigits;
      return emailMatch && phoneMatch;
    });

    if (matchedCaretaker) {
      return jsonResponse(
        {ok: true, patient, caretaker: matchedCaretaker},
        200,
      );
    }
  }

  return jsonResponse(
    {
      error:
        'Phone number, email, or Patient Link Code does not match any caretaker record.',
    },
    404,
  );
}

async function handleForgotPasswordVerify(request, env, clientIp) {
  const body = await parseJsonBody(request);
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phoneDigits = normalizePhoneDigits(body?.phone || '');
  const dobIso = typeof body?.dob === 'string' ? body.dob.trim() : '';

  if (!isValidEmail(email)) {
    return jsonResponse({error: 'Enter a valid registered email address.'}, 400);
  }
  if (!isValidPhoneDigits(phoneDigits)) {
    return jsonResponse({error: 'Enter your registered phone number.'}, 400);
  }
  if (!isValidIsoDob(dobIso)) {
    return jsonResponse({error: 'Select your registered Date of Birth.'}, 400);
  }

  if (
    !checkRateLimitBucket(
      resetBuckets,
      `${clientIp}:${email}`,
      RESET_RATE_LIMIT_MAX_REQUESTS,
    )
  ) {
    return jsonResponse(
      {error: 'Too many verification attempts. Please wait a few minutes.'},
      429,
    );
  }

  const hmacSecret = getHmacSecret(env);
  const adminCtx = await getFirebaseAdminContext(env);
  if (!hmacSecret || !adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Password reset service is not configured on server yet.',
    );
  }

  const matched = await verifyPatientIdentityWithDob(
    adminCtx,
    email,
    phoneDigits,
    dobIso,
  );
  if (!matched) {
    return jsonResponse(
      {
        error:
          'Email, phone number, or date of birth does not match any patient account.',
      },
      404,
    );
  }

  const resetToken = await signHmac(
    {
      kind: 'dob-reset-verified',
      authUid: matched.authUid,
      email,
      phoneDigits,
      dob: dobIso,
      exp: Date.now() + RESET_TOKEN_TTL_MS,
    },
    hmacSecret,
  );

  return jsonResponse({ok: true, resetToken}, 200);
}

async function handleForgotPasswordReset(request, env, clientIp) {
  const body = await parseJsonBody(request);
  const email =
    typeof body?.email === 'string' ? body.email.trim().toLowerCase() : '';
  const phoneDigits = normalizePhoneDigits(body?.phone || '');
  const dobIso = typeof body?.dob === 'string' ? body.dob.trim() : '';
  const newPassword =
    typeof body?.newPassword === 'string' ? body.newPassword : '';
  const resetToken = body?.resetToken;

  if (
    !isValidEmail(email) ||
    !isValidPhoneDigits(phoneDigits) ||
    !isValidIsoDob(dobIso)
  ) {
    return jsonResponse(
      {error: 'Invalid email, phone number, or date of birth.'},
      400,
    );
  }
  if (newPassword.length < 6 || newPassword.length > 128) {
    return jsonResponse(
      {error: 'Password must be between 6 and 128 characters.'},
      400,
    );
  }

  if (
    !checkRateLimitBucket(
      resetBuckets,
      `reset:${clientIp}:${email}`,
      RESET_RATE_LIMIT_MAX_REQUESTS,
    )
  ) {
    return jsonResponse(
      {error: 'Too many password reset attempts. Please wait a few minutes.'},
      429,
    );
  }

  const hmacSecret = getHmacSecret(env);
  const adminCtx = await getFirebaseAdminContext(env);
  if (!hmacSecret || !adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Password reset service is not configured on server yet.',
    );
  }

  const verified = await verifyHmac(resetToken, hmacSecret);
  if (
    !verified ||
    verified.kind !== 'dob-reset-verified' ||
    verified.email !== email ||
    verified.phoneDigits !== phoneDigits ||
    verified.dob !== dobIso
  ) {
    return jsonResponse(
      {error: 'Verification expired. Please confirm your details again.'},
      401,
    );
  }

  const matched = await verifyPatientIdentityWithDob(
    adminCtx,
    email,
    phoneDigits,
    dobIso,
  );
  if (!matched || matched.authUid !== verified.authUid) {
    return jsonResponse(
      {
        error:
          'Account verification failed for this email, phone number, and date of birth.',
      },
      404,
    );
  }

  await identityUpdateAccount(adminCtx, {
    localId: matched.authUid,
    password: newPassword,
  });

  return jsonResponse({ok: true}, 200);
}

async function handleUpdateAuthEmail(request, env) {
  const authHeader = request.headers.get('authorization') || '';
  const idToken = authHeader.startsWith('Bearer ')
    ? authHeader.slice(7).trim()
    : '';
  if (!idToken) {
    return jsonResponse({error: 'Authentication required.'}, 401);
  }

  const body = await parseJsonBody(request);
  const newEmail =
    typeof body?.newEmail === 'string'
      ? body.newEmail.trim().toLowerCase()
      : '';

  if (!isValidEmail(newEmail)) {
    return jsonResponse({error: 'Enter a valid email address.'}, 400);
  }

  const adminCtx = await getFirebaseAdminContext(env);
  if (!adminCtx) {
    return buildAdminUnavailableResponse(
      env,
      'Email update service is not configured on server.',
    );
  }

  const callerUser = await identityLookupByIdToken(adminCtx, idToken);
  if (!callerUser?.localId) {
    return jsonResponse({error: 'Invalid or expired session token.'}, 401);
  }

  const existing = await identityLookupByEmail(adminCtx, newEmail);
  if (existing && existing.localId !== callerUser.localId) {
    return jsonResponse(
      {error: 'An account with this email already exists.'},
      409,
    );
  }

  await identityUpdateAccount(adminCtx, {
    localId: callerUser.localId,
    email: newEmail,
    emailVerified: false,
  });

  return jsonResponse({ok: true}, 200);
}

// --- Existing WAQI AQI Helpers ---

function parseFiniteCoordinate(raw, min, max) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  // Round to 3 decimal places (~110m city precision); never log raw GPS coordinates
  return Number(num.toFixed(3));
}

function parseStationId(raw) {
  if (typeof raw !== 'string') {
    return null;
  }
  const trimmed = raw.trim();
  return /^\d{1,8}$/.test(trimmed) ? trimmed : null;
}

function sanitizeCityQuery(raw) {
  if (typeof raw !== 'string') {
    return '';
  }
  return raw
    .split('')
    .filter(ch => {
      const code = ch.charCodeAt(0);
      return code >= 32 && code !== 127;
    })
    .join('')
    .trim()
    .slice(0, 80);
}

function finiteOrUndefined(raw, min, max) {
  if (typeof raw !== 'number' || !Number.isFinite(raw)) {
    return undefined;
  }
  if (raw < min || raw > max) {
    return undefined;
  }
  return Math.round(raw * 10) / 10;
}

function extractAsthmaForecast(forecastDaily) {
  if (!forecastDaily || typeof forecastDaily !== 'object') {
    return undefined;
  }
  const pollutant = Array.isArray(forecastDaily.pm25)
    ? 'pm25'
    : Array.isArray(forecastDaily.o3)
      ? 'o3'
      : Array.isArray(forecastDaily.pm10)
        ? 'pm10'
        : null;
  if (!pollutant) {
    return undefined;
  }
  const todayIso = new Date().toISOString().slice(0, 10);
  const items = forecastDaily[pollutant]
    .filter(
      item =>
        item &&
        typeof item.day === 'string' &&
        item.day >= todayIso &&
        typeof item.avg === 'number' &&
        Number.isFinite(item.avg),
    )
    .slice(0, 3)
    .map(item => ({
      day: item.day,
      pollutant,
      avg: Math.round(item.avg),
      min: finiteOrUndefined(item.min, 0, 1000),
      max: finiteOrUndefined(item.max, 0, 1000),
    }));

  return items.length > 0 ? items : undefined;
}

function normalizeAttributions(rawAttributions) {
  const list = Array.isArray(rawAttributions)
    ? rawAttributions
        .map(item => ({
          name: typeof item?.name === 'string' ? item.name.trim() : '',
          url: typeof item?.url === 'string' ? item.url.trim() : '',
        }))
        .filter(item => item.name.length > 0)
    : [];

  const hasWaqi = list.some(item =>
    item.name.toLowerCase().includes('world air quality index'),
  );
  if (!hasWaqi) {
    list.push({
      name: 'World Air Quality Index Project',
      url: 'https://waqi.info/',
    });
  }
  return list;
}

async function handleAqiProxy(url, env) {
  const token =
    typeof env?.WAQI_API_TOKEN === 'string' ? env.WAQI_API_TOKEN.trim() : '';
  if (!token) {
    return jsonResponse({error: 'AQI provider secret is not configured.'}, 503);
  }

  const stationId = parseStationId(url.searchParams.get('stationId'));
  const lat = parseFiniteCoordinate(url.searchParams.get('lat'), -90, 90);
  const lon = parseFiniteCoordinate(url.searchParams.get('lon'), -180, 180);
  const city = sanitizeCityQuery(url.searchParams.get('city'));

  let feedPath = '';
  if (stationId !== null) {
    feedPath = `@${stationId}`;
  } else if (lat !== null && lon !== null) {
    feedPath = `geo:${lat};${lon}`;
  } else if (city && city.toLowerCase() !== 'here') {
    feedPath = encodeURIComponent(city);
  } else {
    return jsonResponse(
      {error: 'Provide valid lat/lon coordinates or a valid city query.'},
      400,
    );
  }

  try {
    const upstreamUrl = `${WAQI_FEED_BASE}/${feedPath}/?token=${encodeURIComponent(
      token,
    )}`;
    const upstreamRes = await fetchWithTimeout(upstreamUrl, {
      method: 'GET',
      headers: {Accept: 'application/json'},
    });

    if (upstreamRes.status === 429) {
      return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
    }
    if (!upstreamRes.ok) {
      return jsonResponse(
        {error: 'Unable to reach upstream AQI provider.'},
        502,
      );
    }

    const payload = await upstreamRes.json();
    const rawAqi = payload?.data?.aqi;
    const numericAqi = Number(rawAqi);

    if (
      payload?.status !== 'ok' ||
      rawAqi === '-' ||
      rawAqi === '' ||
      !Number.isFinite(numericAqi)
    ) {
      return jsonResponse(
        {error: 'No nearby AQI monitoring station data available.'},
        404,
      );
    }

    const stationGeo = Array.isArray(payload?.data?.city?.geo)
      ? payload.data.city.geo
      : null;

    const iaqi = payload?.data?.iaqi;
    const dominantPollutant =
      typeof payload?.data?.dominentpol === 'string' &&
      payload.data.dominentpol.trim()
        ? payload.data.dominentpol.trim().toLowerCase().slice(0, 16)
        : undefined;
    const forecast = extractAsthmaForecast(payload?.data?.forecast?.daily);

    return jsonResponse(
      {
        status: 'ok',
        aqi: Math.max(0, Math.round(numericAqi)),
        dominantPollutant,
        pm25: finiteOrUndefined(iaqi?.pm25?.v, 0, 1000),
        pm10: finiteOrUndefined(iaqi?.pm10?.v, 0, 1000),
        o3: finiteOrUndefined(iaqi?.o3?.v, 0, 1000),
        no2: finiteOrUndefined(iaqi?.no2?.v, 0, 1000),
        so2: finiteOrUndefined(iaqi?.so2?.v, 0, 1000),
        temperatureC: finiteOrUndefined(iaqi?.t?.v, -60, 65),
        humidityPct: finiteOrUndefined(iaqi?.h?.v, 0, 100),
        forecast,
        stationId:
          typeof payload?.data?.idx === 'number' &&
          Number.isFinite(payload.data.idx)
            ? String(payload.data.idx)
            : undefined,
        stationName:
          typeof payload?.data?.city?.name === 'string'
            ? payload.data.city.name.trim()
            : undefined,
        stationUrl:
          typeof payload?.data?.city?.url === 'string'
            ? payload.data.city.url.trim()
            : undefined,
        stationGeo:
          stationGeo &&
          Number.isFinite(Number(stationGeo[0])) &&
          Number.isFinite(Number(stationGeo[1]))
            ? [Number(stationGeo[0]), Number(stationGeo[1])]
            : undefined,
        stationObservedAtIso:
          typeof payload?.data?.time?.iso === 'string'
            ? payload.data.time.iso
            : undefined,
        stationObservedAtText:
          typeof payload?.data?.time?.s === 'string'
            ? payload.data.time.s
            : undefined,
        stationObservedUnixSec:
          typeof payload?.data?.time?.v === 'number'
            ? payload.data.time.v
            : undefined,
        attributions: normalizeAttributions(payload?.data?.attributions),
      },
      200,
    );
  } catch (err) {
    if (err && err.name === 'AbortError') {
      return jsonResponse({error: 'AQI upstream request timed out.'}, 504);
    }
    return jsonResponse({error: 'Unable to retrieve AQI reading.'}, 502);
  }
}

export default {
  async fetch(request, env) {
    const clientIp = getClientIp(request);

    if (
      !checkRateLimitBucket(requestBuckets, clientIp, RATE_LIMIT_MAX_REQUESTS)
    ) {
      return jsonResponse(
        {error: 'Rate limit exceeded. Please wait before trying again.'},
        429,
      );
    }

    const url = new URL(request.url);
    const path = url.pathname.replace(/\/+$/, '') || '/';

    try {
      if (request.method === 'GET' && path === '/') {
        return await handleAqiProxy(url, env);
      }
      if (request.method === 'POST' && path === '/auth/check-phone') {
        return await handleCheckPhone(request, env);
      }
      if (request.method === 'POST' && path === '/auth/check-link-code') {
        return await handleCheckLinkCode(request, env);
      }
      if (request.method === 'POST' && path === '/auth/caretaker-login') {
        return await handleCaretakerLogin(request, env, clientIp);
      }
      if (request.method === 'POST' && path === '/auth/forgot-password/verify') {
        return await handleForgotPasswordVerify(request, env, clientIp);
      }
      if (request.method === 'POST' && path === '/auth/forgot-password/reset') {
        return await handleForgotPasswordReset(request, env, clientIp);
      }
      if (request.method === 'POST' && path === '/auth/update-email') {
        return await handleUpdateAuthEmail(request, env);
      }
      return jsonResponse({error: 'Endpoint or method not allowed.'}, 405);
    } catch (err) {
      if (err && err.name === 'AbortError') {
        return jsonResponse({error: 'Upstream request timed out.'}, 504);
      }
      return jsonResponse(
        {error: err instanceof Error ? err.message : 'Server error.'},
        502,
      );
    }
  },
};

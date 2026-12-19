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
    return `${isoMatch[1]}-${isoMatch[2].padStart(
      2,
      '0',
    )}-${isoMatch[3].padStart(2, '0')}`;
  }
  const dmyMatch = /^(\d{1,2})[-/](\d{1,2})[-/](\d{4})$/.exec(trimmed);
  if (dmyMatch) {
    return `${dmyMatch[3]}-${dmyMatch[2].padStart(
      2,
      '0',
    )}-${dmyMatch[1].padStart(2, '0')}`;
  }
  return trimmed;
}

function stripWrappingQuotes(value) {
  return typeof value === 'string'
    ? value
        .trim()
        .replace(/^["']|["']$/g, '')
        .trim()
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
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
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
  if (parsedSa.reason === 'invalid_json' || parsedSa.reason === 'incomplete') {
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

  if (
    !isValidEmail(email) ||
    !isValidPhoneDigits(phoneDigits) ||
    code.length < 6
  ) {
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
    return jsonResponse(
      {error: 'Enter a valid registered email address.'},
      400,
    );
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

const WAQI_API_BASE = 'https://api.waqi.info';
const NOMINATIM_SEARCH_ENDPOINT = 'https://nominatim.openstreetmap.org/search';
const OPEN_METEO_SEARCH_ENDPOINT =
  'https://geocoding-api.open-meteo.com/v1/search';

const COUNTRY_NAME_ALIASES = new Set([
  'india',
  'in',
  'united states',
  'united states of america',
  'usa',
  'us',
  'united kingdom',
  'uk',
  'gb',
  'great britain',
  'canada',
  'ca',
  'united arab emirates',
  'uae',
  'ae',
  'singapore',
  'sg',
]);

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const toRad = deg => (deg * Math.PI) / 180;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) *
      Math.cos(toRad(lat2)) *
      Math.sin(dLon / 2) *
      Math.sin(dLon / 2);
  const c = 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
  return 6371 * c;
}

function parseNumericAqi(rawAqi) {
  if (
    rawAqi === null ||
    rawAqi === undefined ||
    rawAqi === '-' ||
    rawAqi === ''
  ) {
    return null;
  }
  const num = Number(rawAqi);
  if (!Number.isFinite(num) || num < 0) {
    return null;
  }
  return Math.round(num);
}

function cleanStationAreaLabel(rawName, country = '', state = '') {
  if (typeof rawName !== 'string') {
    return '';
  }
  const normalizedCountry = sanitizeCityQuery(country).toLowerCase();
  const normalizedState = sanitizeCityQuery(state).toLowerCase();
  const rawParts = rawName
    .split(/[,;]+/)
    .map(part => part.trim())
    .filter(Boolean);

  if (rawParts.length === 0) {
    return '';
  }

  const trimmedParts = [...rawParts];
  while (trimmedParts.length > 1) {
    const tail = trimmedParts[trimmedParts.length - 1].toLowerCase();
    const isCountryTail =
      (normalizedCountry && tail === normalizedCountry) ||
      COUNTRY_NAME_ALIASES.has(tail);
    const isStateTail = normalizedState && tail === normalizedState;
    if (isCountryTail || isStateTail) {
      trimmedParts.pop();
    } else {
      break;
    }
  }

  return trimmedParts.join(', ');
}

const CITY_ALIAS_GROUPS = [
  ['mahesana', 'mehsana'],
  ['ahmedabad', 'ahmadabad'],
  ['vadodara', 'baroda'],
  ['bengaluru', 'bangalore'],
  ['mumbai', 'bombay'],
  ['kolkata', 'calcutta'],
  ['chennai', 'madras'],
  ['gurugram', 'gurgaon'],
  ['prayagraj', 'allahabad'],
  ['varanasi', 'benares'],
  ['kochi', 'cochin'],
  ['thiruvananthapuram', 'trivandrum'],
  ['pune', 'poona'],
  ['puducherry', 'pondicherry'],
  ['new delhi', 'delhi'],
];

function normalizeCityToken(raw) {
  return String(raw || '')
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\([^)]*\)/g, ' ')
    .replace(
      /\b(district|taluka|tehsil|subdistrict|county|municipality|municipal corporation|metropolitan region)\b/g,
      ' ',
    )
    .replace(/[.,;]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function expandCityAliases(rawCandidates) {
  const expanded = new Set();
  for (const raw of rawCandidates) {
    const clean = normalizeCityToken(raw);
    if (!clean) {
      continue;
    }
    expanded.add(clean);
    for (const group of CITY_ALIAS_GROUPS) {
      if (group.includes(clean)) {
        for (const member of group) {
          expanded.add(member);
        }
      }
    }
  }
  return Array.from(expanded);
}

function escapeRegExp(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function doesStationNameMatchTargets(rawStationName, country, state, targets) {
  if (!rawStationName || !Array.isArray(targets) || targets.length === 0) {
    return false;
  }
  const areaLabel = cleanStationAreaLabel(rawStationName, country, state);
  const rawSegments = areaLabel
    .split(/[,;/]+/)
    .map(seg => normalizeCityToken(seg))
    .filter(Boolean);
  const fullNormalized = normalizeCityToken(areaLabel);

  for (const target of targets) {
    if (!target || target.length < 2) {
      continue;
    }
    if (rawSegments.some(seg => seg === target)) {
      return true;
    }
    // Also match hyphenated or prefixed WAQI station names like "SAC ISRO Bopal" or "Los Angeles-North"
    const boundaryRe = new RegExp(
      `(?:^|\\s|-)${escapeRegExp(target)}(?:$|\\s|-)`,
    );
    if (
      rawSegments.some(seg => boundaryRe.test(seg)) ||
      boundaryRe.test(fullNormalized)
    ) {
      return true;
    }
  }
  return false;
}

function extractCityGroupFromLabel(label) {
  const parts = String(label || '')
    .split(',')
    .map(p => p.trim())
    .filter(Boolean);
  if (parts.length <= 1) {
    return parts[0] || '';
  }
  return parts[parts.length - 1];
}

function buildAqiSuccessBody(payload, userLat = null, userLon = null) {
  const numericAqi = parseNumericAqi(payload?.data?.aqi);
  const stationGeoRaw = Array.isArray(payload?.data?.city?.geo)
    ? payload.data.city.geo
    : null;
  const stationGeo =
    stationGeoRaw &&
    Number.isFinite(Number(stationGeoRaw[0])) &&
    Number.isFinite(Number(stationGeoRaw[1]))
      ? [Number(stationGeoRaw[0]), Number(stationGeoRaw[1])]
      : undefined;

  const nearestAreaDistanceKm =
    stationGeo && userLat !== null && userLon !== null
      ? Math.round(
          haversineDistanceKm(userLat, userLon, stationGeo[0], stationGeo[1]) *
            10,
        ) / 10
      : undefined;

  const iaqi = payload?.data?.iaqi;
  const dominantPollutant =
    typeof payload?.data?.dominentpol === 'string' &&
    payload.data.dominentpol.trim()
      ? payload.data.dominentpol.trim().toLowerCase().slice(0, 16)
      : undefined;
  const forecast = extractAsthmaForecast(payload?.data?.forecast?.daily);

  return {
    status: 'ok',
    aqi: numericAqi ?? 0,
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
    stationGeo,
    nearestAreaDistanceKm,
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
  };
}

async function fetchWaqiFeed(feedPath, token) {
  const upstreamUrl = `${WAQI_FEED_BASE}/${feedPath}/?token=${encodeURIComponent(
    token,
  )}`;
  const upstreamRes = await fetchWithTimeout(upstreamUrl, {
    method: 'GET',
    headers: {Accept: 'application/json'},
  });
  if (upstreamRes.status === 429) {
    return {kind: 'rate-limit', payload: null};
  }
  if (!upstreamRes.ok) {
    return {kind: 'http-error', payload: null};
  }
  const payload = await upstreamRes.json();
  const numericAqi = parseNumericAqi(payload?.data?.aqi);
  if (payload?.status !== 'ok' || numericAqi === null) {
    return {kind: 'no-data', payload};
  }
  return {kind: 'ok', payload};
}

async function queryWaqiMapBounds(south, west, north, east, token) {
  const clampLat = v => Math.max(-85, Math.min(85, Number(v.toFixed(4))));
  const clampLon = v => Math.max(-180, Math.min(180, Number(v.toFixed(4))));
  const latlng = `${clampLat(south)},${clampLon(west)},${clampLat(
    north,
  )},${clampLon(east)}`;

  const endpoints = [
    `${WAQI_API_BASE}/v2/map/bounds/?latlng=${latlng}&networks=all&token=${encodeURIComponent(
      token,
    )}`,
    `${WAQI_API_BASE}/map/bounds/?latlng=${latlng}&token=${encodeURIComponent(
      token,
    )}`,
  ];

  for (const endpoint of endpoints) {
    try {
      const res = await fetchWithTimeout(endpoint, {
        method: 'GET',
        headers: {Accept: 'application/json'},
      });
      if (!res.ok) {
        continue;
      }
      const json = await res.json();
      if (json?.status === 'ok' && Array.isArray(json.data)) {
        return json.data;
      }
    } catch {
      // Try next bounds endpoint
    }
  }
  return [];
}

async function queryWaqiSearch(keyword, token) {
  const clean = sanitizeCityQuery(keyword);
  if (!clean) {
    return [];
  }
  try {
    const endpoint = `${WAQI_API_BASE}/search/?keyword=${encodeURIComponent(
      clean,
    )}&token=${encodeURIComponent(token)}`;
    const res = await fetchWithTimeout(endpoint, {
      method: 'GET',
      headers: {Accept: 'application/json'},
    });
    if (!res.ok) {
      return [];
    }
    const json = await res.json();
    if (json?.status === 'ok' && Array.isArray(json.data)) {
      return json.data;
    }
  } catch {
    // Non-fatal fallback
  }
  return [];
}

async function findNearestValidStationFeed(
  lat,
  lon,
  token,
  maxDistanceLimitKm = 2500,
) {
  const searchDeltas = [0.35, 1.0, 2.5, 6.0, 12.0];
  const checkedUids = new Set();

  for (const delta of searchDeltas) {
    const rows = await queryWaqiMapBounds(
      Math.max(-85, lat - delta),
      Math.max(-180, lon - delta),
      Math.min(85, lat + delta),
      Math.min(180, lon + delta),
      token,
    );
    const candidates = rows
      .map(item => {
        const uid = item?.uid;
        const sLat = Number(item?.lat);
        const sLon = Number(item?.lon);
        const numericAqi = parseNumericAqi(item?.aqi);
        if (
          typeof uid !== 'number' ||
          !Number.isFinite(uid) ||
          uid <= 0 ||
          !Number.isFinite(sLat) ||
          !Number.isFinite(sLon) ||
          numericAqi === null
        ) {
          return null;
        }
        const distanceKm = haversineDistanceKm(lat, lon, sLat, sLon);
        if (distanceKm > maxDistanceLimitKm) {
          return null;
        }
        return {uid: String(Math.trunc(uid)), distanceKm};
      })
      .filter(Boolean)
      .sort((a, b) => a.distanceKm - b.distanceKm);

    for (const candidate of candidates.slice(0, 4)) {
      if (checkedUids.has(candidate.uid)) {
        continue;
      }
      checkedUids.add(candidate.uid);
      const feedRes = await fetchWaqiFeed(`@${candidate.uid}`, token);
      if (feedRes.kind === 'rate-limit') {
        return {kind: 'rate-limit', payload: null, distanceKm: null};
      }
      if (feedRes.kind === 'ok' && feedRes.payload) {
        return {
          kind: 'ok',
          payload: feedRes.payload,
          distanceKm: candidate.distanceKm,
        };
      }
    }
  }

  // Final global WAQI geo fallback when sparse region has no station inside bounds
  const globalGeoFeed = await fetchWaqiFeed(`geo:${lat};${lon}`, token);
  if (globalGeoFeed.kind === 'rate-limit') {
    return {kind: 'rate-limit', payload: null, distanceKm: null};
  }
  if (globalGeoFeed.kind === 'ok' && globalGeoFeed.payload) {
    const sGeo = globalGeoFeed.payload?.data?.city?.geo;
    const sLat = Array.isArray(sGeo) ? Number(sGeo[0]) : NaN;
    const sLon = Array.isArray(sGeo) ? Number(sGeo[1]) : NaN;
    const dist =
      Number.isFinite(sLat) && Number.isFinite(sLon)
        ? haversineDistanceKm(lat, lon, sLat, sLon)
        : null;
    return {
      kind: 'ok',
      payload: globalGeoFeed.payload,
      distanceKm: dist,
    };
  }

  return {kind: 'no-data', payload: null, distanceKm: null};
}

function isPointInRing(lon, lat, ring) {
  if (!Array.isArray(ring) || ring.length < 3) {
    return false;
  }
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i]?.[0]);
    const yi = Number(ring[i]?.[1]);
    const xj = Number(ring[j]?.[0]);
    const yj = Number(ring[j]?.[1]);
    if (
      !Number.isFinite(xi) ||
      !Number.isFinite(yi) ||
      !Number.isFinite(xj) ||
      !Number.isFinite(yj)
    ) {
      continue;
    }
    const intersects =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) {
      inside = !inside;
    }
  }
  return inside;
}

function isPointInPolygonRings(lon, lat, rings) {
  if (!Array.isArray(rings) || rings.length === 0) {
    return false;
  }
  if (!isPointInRing(lon, lat, rings[0])) {
    return false;
  }
  for (let i = 1; i < rings.length; i++) {
    if (isPointInRing(lon, lat, rings[i])) {
      return false;
    }
  }
  return true;
}

function isPointInGeoJson(lat, lon, geojson) {
  if (!geojson || typeof geojson !== 'object') {
    return true;
  }
  if (geojson.type === 'Polygon' && Array.isArray(geojson.coordinates)) {
    return isPointInPolygonRings(lon, lat, geojson.coordinates);
  }
  if (geojson.type === 'MultiPolygon' && Array.isArray(geojson.coordinates)) {
    return geojson.coordinates.some(poly =>
      isPointInPolygonRings(lon, lat, poly),
    );
  }
  return true;
}

function isPointInGeoJsonWithSlack(lat, lon, geojson) {
  if (!geojson || !isPointInGeoJson) {
    return true;
  }
  if (isPointInGeoJson(lat, lon, geojson)) {
    return true;
  }
  // Small ~3.5km coastal / polygon-simplification tolerance
  const slack = 0.035;
  return (
    isPointInGeoJson(lat + slack, lon, geojson) ||
    isPointInGeoJson(lat - slack, lon, geojson) ||
    isPointInGeoJson(lat, lon + slack, geojson) ||
    isPointInGeoJson(lat, lon - slack, geojson)
  );
}

async function resolveStateGeoInfo(country, state, countryCode) {
  const ccLower =
    typeof countryCode === 'string' && /^[A-Za-z]{2}$/.test(countryCode.trim())
      ? countryCode.trim().toLowerCase()
      : '';

  const nominatimQueries = [];
  if (state && country && state.toLowerCase() !== country.toLowerCase()) {
    const p1 = new URLSearchParams({
      state,
      country,
      format: 'jsonv2',
      polygon_geojson: '1',
      polygon_threshold: '0.01',
      limit: '4',
    });
    if (ccLower) {
      p1.set('countrycodes', ccLower);
    }
    nominatimQueries.push(`${NOMINATIM_SEARCH_ENDPOINT}?${p1.toString()}`);
  }

  const freeQuery =
    state && country && state.toLowerCase() !== country.toLowerCase()
      ? `${state}, ${country}`
      : country || state;
  if (freeQuery) {
    const p2 = new URLSearchParams({
      q: freeQuery,
      format: 'jsonv2',
      polygon_geojson: '1',
      polygon_threshold: '0.01',
      limit: '4',
    });
    if (ccLower) {
      p2.set('countrycodes', ccLower);
    }
    nominatimQueries.push(`${NOMINATIM_SEARCH_ENDPOINT}?${p2.toString()}`);
  }

  for (const nomUrl of nominatimQueries) {
    try {
      const res = await fetchWithTimeout(nomUrl, {
        method: 'GET',
        headers: {
          Accept: 'application/json',
          'User-Agent': 'AerionMobileApp/1.0 (asthma-aqi-app)',
        },
      });
      if (!res.ok) {
        continue;
      }
      const list = await res.json();
      if (!Array.isArray(list) || list.length === 0) {
        continue;
      }
      const preferred =
        list.find(item =>
          ['state', 'province', 'region', 'administrative'].includes(
            String(item?.addresstype || item?.type || '').toLowerCase(),
          ),
        ) || list[0];

      const bbox = Array.isArray(preferred?.boundingbox)
        ? preferred.boundingbox
        : null;
      if (bbox && bbox.length === 4) {
        let south = Number(bbox[0]);
        let north = Number(bbox[1]);
        let west = Number(bbox[2]);
        let east = Number(bbox[3]);
        if (
          Number.isFinite(south) &&
          Number.isFinite(north) &&
          Number.isFinite(west) &&
          Number.isFinite(east)
        ) {
          if (south > north) {
            [south, north] = [north, south];
          }
          let geojson =
            preferred?.geojson &&
            (preferred.geojson.type === 'Polygon' ||
              preferred.geojson.type === 'MultiPolygon')
              ? preferred.geojson
              : null;

          // Cap extreme antimeridian/continental bounding boxes around centroid
          if (east < west || east - west > 45 || north - south > 35) {
            const cLat = Number(preferred?.lat);
            const cLon = Number(preferred?.lon);
            if (Number.isFinite(cLat) && Number.isFinite(cLon)) {
              south = cLat - 4.0;
              north = cLat + 4.0;
              west = cLon - 5.0;
              east = cLon + 5.0;
            }
            geojson = null;
          }
          return {bounds: {south, north, west, east}, geojson};
        }
      }
    } catch {
      // Fallback below
    }
  }

  // Fallback to Open-Meteo geocoding centroid -> +/-1.8 degree box
  const searchTarget = state && state !== country ? state : country;
  if (searchTarget) {
    try {
      const omUrl = `${OPEN_METEO_SEARCH_ENDPOINT}?name=${encodeURIComponent(
        searchTarget,
      )}&count=6&language=en&format=json`;
      const res = await fetchWithTimeout(omUrl, {
        method: 'GET',
        headers: {Accept: 'application/json'},
      });
      if (res.ok) {
        const json = await res.json();
        const rows = Array.isArray(json?.results) ? json.results : [];
        const match =
          rows.find(
            r =>
              (ccLower &&
                typeof r?.country_code === 'string' &&
                r.country_code.toLowerCase() === ccLower) ||
              (country &&
                typeof r?.country === 'string' &&
                r.country.toLowerCase() === country.toLowerCase()),
          ) || rows[0];
        if (
          match &&
          Number.isFinite(Number(match.latitude)) &&
          Number.isFinite(Number(match.longitude))
        ) {
          const cLat = Number(match.latitude);
          const cLon = Number(match.longitude);
          return {
            bounds: {
              south: cLat - 1.8,
              north: cLat + 1.8,
              west: cLon - 2.0,
              east: cLon + 2.0,
            },
            geojson: null,
          };
        }
      }
    } catch {
      // Give up bounding box lookup; /search still runs
    }
  }

  return null;
}

async function queryWaqiMapBoundsTiled(bounds, token) {
  if (!bounds) {
    return [];
  }
  const latSpan = bounds.north - bounds.south;
  const lonSpan = bounds.east - bounds.west;
  if (latSpan <= 1.2 && lonSpan <= 1.2) {
    return queryWaqiMapBounds(
      bounds.south,
      bounds.west,
      bounds.north,
      bounds.east,
      token,
    );
  }

  const rows = 3;
  const cols = 3;
  const latStep = latSpan / rows;
  const lonStep = lonSpan / cols;
  const tilePromises = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const s = bounds.south + r * latStep;
      const n =
        r === rows - 1 ? bounds.north : bounds.south + (r + 1) * latStep;
      const w = bounds.west + c * lonStep;
      const e = c === cols - 1 ? bounds.east : bounds.west + (c + 1) * lonStep;
      tilePromises.push(queryWaqiMapBounds(s, w, n, e, token));
    }
  }
  const tileResults = await Promise.all(tilePromises);
  return tileResults.flat();
}

const COUNTRIES_NOW_BASE = 'https://countriesnow.space/api/v0.1/countries';
const COUNTRIES_NOW_NAME_MAP = {
  palestine: 'Palestinian Territory Occupied',
  'hong kong': 'Hong Kong S.A.R.',
  macau: 'Macau S.A.R.',
  'vatican city': 'Vatican City State (Holy See)',
};

function stripDiacritics(raw) {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\s+/g, ' ')
    .trim();
}

function deduplicateCities(rawList) {
  const byAsciiKey = new Map();
  for (const rawItem of rawList) {
    if (typeof rawItem !== 'string') {
      continue;
    }
    const clean = rawItem.trim().replace(/\s+/g, ' ');
    if (!clean) {
      continue;
    }
    const asciiKey = stripDiacritics(clean).toLowerCase();
    if (!asciiKey) {
      continue;
    }
    const existing = byAsciiKey.get(asciiKey);
    if (!existing) {
      byAsciiKey.set(asciiKey, clean);
    } else {
      // Prefer plain ASCII spelling when both accented & ASCII exist
      const existingIsAscii = /^[\x20-\x7E]+$/.test(existing);
      const currentIsAscii = /^[\x20-\x7E]+$/.test(clean);
      if (!existingIsAscii && currentIsAscii) {
        byAsciiKey.set(asciiKey, clean);
      }
    }
  }
  return Array.from(byAsciiKey.values())
    .sort((a, b) => a.localeCompare(b, undefined, {sensitivity: 'base'}))
    .slice(0, 2000);
}

async function fetchStateCitiesDirectory(country, state) {
  const mappedCountry =
    COUNTRIES_NOW_NAME_MAP[country.trim().toLowerCase()] || country.trim();
  const cleanState = (state || '').trim();
  const hasDistinctState =
    Boolean(cleanState) &&
    cleanState.toLowerCase() !== country.trim().toLowerCase() &&
    cleanState.toLowerCase() !== mappedCountry.toLowerCase();

  if (hasDistinctState) {
    try {
      const res = await fetchWithTimeout(`${COUNTRIES_NOW_BASE}/state/cities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({country: mappedCountry, state: cleanState}),
      });
      if (res.ok) {
        const json = await res.json();
        if (!json?.error && Array.isArray(json?.data) && json.data.length > 0) {
          return deduplicateCities(json.data);
        }
      }
    } catch {
      // Fall back to country-wide cities below if distinct state fails
    }
  } else {
    try {
      const res = await fetchWithTimeout(`${COUNTRIES_NOW_BASE}/cities`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({country: mappedCountry}),
      });
      if (res.ok) {
        const json = await res.json();
        if (!json?.error && Array.isArray(json?.data) && json.data.length > 0) {
          return deduplicateCities(json.data);
        }
      }
    } catch {
      // Non-fatal
    }
  }
  return [];
}

async function handleStationsLookup(request, url, env) {
  const token =
    typeof env?.WAQI_API_TOKEN === 'string' ? env.WAQI_API_TOKEN.trim() : '';
  if (!token) {
    return jsonResponse({error: 'AQI provider secret is not configured.'}, 503);
  }

  const country = sanitizeCityQuery(url.searchParams.get('country'));
  const state = sanitizeCityQuery(url.searchParams.get('state'));
  const countryCode = sanitizeCityQuery(url.searchParams.get('countryCode'))
    .toUpperCase()
    .slice(0, 2);

  if (!country) {
    return jsonResponse({error: 'Provide a valid country query.'}, 400);
  }

  const cacheUrl = new URL(
    'https://aerion-stations-cache.internal/stations-v5',
  );
  cacheUrl.searchParams.set('cc', countryCode || '');
  cacheUrl.searchParams.set('country', country.toLowerCase());
  cacheUrl.searchParams.set('state', state.toLowerCase());

  let cache = null;
  try {
    cache = caches?.default || null;
    if (cache) {
      const cached = await cache.match(cacheUrl.toString());
      if (cached) {
        return cached;
      }
    }
  } catch {
    cache = null;
  }

  const searchKeyword =
    state && state.toLowerCase() !== country.toLowerCase() ? state : country;

  const geoInfoPromise = resolveStateGeoInfo(country, state, countryCode);
  const searchPromise = queryWaqiSearch(searchKeyword, token);
  const citiesPromise = fetchStateCitiesDirectory(country, state);

  const [geoInfo, searchRows, directoryCities] = await Promise.all([
    geoInfoPromise,
    searchPromise,
    citiesPromise,
  ]);
  const boundsRows = geoInfo?.bounds
    ? await queryWaqiMapBoundsTiled(geoInfo.bounds, token)
    : [];

  const bounds = geoInfo?.bounds || null;
  const geojson = geoInfo?.geojson || null;
  const byUid = new Map();

  const isInsideTargetRegion = (lat, lon) => {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) {
      return !bounds;
    }
    if (bounds) {
      const pad = 0.08;
      if (
        lat < bounds.south - pad ||
        lat > bounds.north + pad ||
        lon < bounds.west - pad ||
        lon > bounds.east + pad
      ) {
        return false;
      }
    }
    if (geojson) {
      return isPointInGeoJsonWithSlack(lat, lon, geojson);
    }
    return true;
  };

  const upsertStation = (rawItem, fromSearch, bypassPolygonFilter = false) => {
    const uidNum = Number(rawItem?.uid);
    if (!Number.isFinite(uidNum) || uidNum <= 0) {
      return;
    }
    const stationId = String(Math.trunc(uidNum));
    const rawName =
      typeof rawItem?.station?.name === 'string'
        ? rawItem.station.name.trim()
        : '';
    if (!rawName) {
      return;
    }

    const numericAqi = parseNumericAqi(rawItem?.aqi);
    const lat = Number(
      rawItem?.lat ??
        (Array.isArray(rawItem?.station?.geo) ? rawItem.station.geo[0] : NaN),
    );
    const lon = Number(
      rawItem?.lon ??
        (Array.isArray(rawItem?.station?.geo) ? rawItem.station.geo[1] : NaN),
    );
    const itemCountryCode =
      typeof rawItem?.station?.country === 'string'
        ? rawItem.station.country.trim().toUpperCase()
        : '';
    if (countryCode && itemCountryCode && itemCountryCode !== countryCode) {
      return;
    }
    if (!bypassPolygonFilter && !isInsideTargetRegion(lat, lon)) {
      return;
    }

    const areaLabel = cleanStationAreaLabel(rawName, country, state);
    if (!areaLabel) {
      return;
    }

    const existing = byUid.get(stationId);
    if (existing) {
      if (existing.aqi === null && numericAqi !== null) {
        existing.aqi = numericAqi;
      }
      if (fromSearch) {
        existing.matchedSearch = true;
      }
      return;
    }

    byUid.set(stationId, {
      stationId,
      name: areaLabel,
      rawName,
      cityGroup: extractCityGroupFromLabel(areaLabel),
      aqi: numericAqi,
      lat: Number.isFinite(lat) ? Number(lat.toFixed(4)) : undefined,
      lon: Number.isFinite(lon) ? Number(lon.toFixed(4)) : undefined,
      matchedSearch: Boolean(fromSearch),
    });
  };

  for (const row of boundsRows) {
    upsertStation(row, false, false);
  }
  for (const row of searchRows) {
    upsertStation(row, true, false);
  }

  // Safety fallback if strict polygon excluded everything for an unusual territory
  if (byUid.size === 0 && boundsRows.length > 0) {
    for (const row of boundsRows) {
      upsertStation(row, false, true);
    }
  }

  const stations = Array.from(byUid.values())
    .sort((a, b) => {
      const aLive = a.aqi !== null ? 0 : 1;
      const bLive = b.aqi !== null ? 0 : 1;
      if (aLive !== bLive) {
        return aLive - bLive;
      }
      const groupCmp = a.cityGroup.localeCompare(b.cityGroup, undefined, {
        sensitivity: 'base',
      });
      if (groupCmp !== 0) {
        return groupCmp;
      }
      return a.name.localeCompare(b.name, undefined, {sensitivity: 'base'});
    })
    .slice(0, 250);

  const response = new Response(
    JSON.stringify({
      status: 'ok',
      country,
      state,
      nearbyFallback: false,
      stations,
      cities: directoryCities,
    }),
    {
      status: 200,
      headers: {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=1800',
        'X-Content-Type-Options': 'nosniff',
        'Access-Control-Allow-Origin': '*',
      },
    },
  );

  if (cache && (stations.length > 0 || directoryCities.length > 0)) {
    try {
      await cache.put(cacheUrl.toString(), response.clone());
    } catch {
      // Cache write is best-effort
    }
  }

  return response;
}

function parseCandidateList(rawParam) {
  if (typeof rawParam !== 'string' || !rawParam.trim()) {
    return [];
  }
  return rawParam
    .split(',')
    .map(item => sanitizeCityQuery(item))
    .filter(Boolean)
    .slice(0, 6);
}

async function findStrictCityStationFeed(
  targetCandidates,
  {
    country = '',
    state = '',
    countryCode = '',
    refLat = null,
    refLon = null,
    maxBoundsDistKm = 35,
  },
  token,
) {
  const cleanTargets = expandCityAliases(targetCandidates);
  if (cleanTargets.length === 0) {
    return {kind: 'no-data', payload: null};
  }

  const distinctSearchTerms = Array.from(
    new Set(targetCandidates.map(t => sanitizeCityQuery(t)).filter(Boolean)),
  ).slice(0, 2);

  const searchPromises = distinctSearchTerms.map(term =>
    queryWaqiSearch(term, token),
  );
  const directFeedPromises = distinctSearchTerms.map(term =>
    fetchWaqiFeed(encodeURIComponent(term), token),
  );
  const boundsPromise =
    refLat !== null && refLon !== null
      ? queryWaqiMapBounds(
          refLat - 0.35,
          refLon - 0.35,
          refLat + 0.35,
          refLon + 0.35,
          token,
        )
      : Promise.resolve([]);

  const [boundsRows, searchLists, feedResults] = await Promise.all([
    boundsPromise,
    Promise.all(searchPromises),
    Promise.all(directFeedPromises),
  ]);

  const rateLimited = feedResults.some(f => f.kind === 'rate-limit');
  if (rateLimited) {
    return {kind: 'rate-limit', payload: null};
  }

  const candidateMap = new Map();

  // Add validated direct /feed/<city> results into candidateMap so closest station inside city wins
  for (const feedRes of feedResults) {
    if (feedRes.kind !== 'ok' || !feedRes.payload) {
      continue;
    }
    const uidNum = Number(feedRes.payload?.data?.idx);
    const stationName = feedRes.payload?.data?.city?.name || '';
    const stationGeo = Array.isArray(feedRes.payload?.data?.city?.geo)
      ? feedRes.payload.data.city.geo
      : null;
    const sLat = stationGeo ? Number(stationGeo[0]) : NaN;
    const sLon = stationGeo ? Number(stationGeo[1]) : NaN;
    const distKm =
      refLat !== null &&
      refLon !== null &&
      Number.isFinite(sLat) &&
      Number.isFinite(sLon)
        ? haversineDistanceKm(refLat, refLon, sLat, sLon)
        : 0;
    if (
      distKm <= maxBoundsDistKm &&
      doesStationNameMatchTargets(stationName, country, state, cleanTargets)
    ) {
      const uid =
        Number.isFinite(uidNum) && uidNum > 0
          ? String(Math.trunc(uidNum))
          : `feed:${stationName}`;
      candidateMap.set(uid, {
        uid,
        distKm,
        priorityBoost: 0,
        payload: feedRes.payload,
      });
    }
  }

  const considerItem = (row, priorityBoost) => {
    const uidNum = Number(row?.uid);
    const numAqi = parseNumericAqi(row?.aqi);
    const rawName =
      typeof row?.station?.name === 'string' ? row.station.name.trim() : '';
    if (
      !Number.isFinite(uidNum) ||
      uidNum <= 0 ||
      numAqi === null ||
      !rawName
    ) {
      return;
    }
    const rowCountry =
      typeof row?.station?.country === 'string'
        ? row.station.country.trim().toUpperCase()
        : '';
    if (countryCode && rowCountry && rowCountry !== countryCode) {
      return;
    }
    if (!doesStationNameMatchTargets(rawName, country, state, cleanTargets)) {
      return;
    }
    const sLat = Number(
      row?.lat ?? (Array.isArray(row?.station?.geo) ? row.station.geo[0] : NaN),
    );
    const sLon = Number(
      row?.lon ?? (Array.isArray(row?.station?.geo) ? row.station.geo[1] : NaN),
    );
    const distKm =
      refLat !== null &&
      refLon !== null &&
      Number.isFinite(sLat) &&
      Number.isFinite(sLon)
        ? haversineDistanceKm(refLat, refLon, sLat, sLon)
        : 1000;

    if (
      refLat !== null &&
      refLon !== null &&
      Number.isFinite(sLat) &&
      Number.isFinite(sLon)
    ) {
      if (distKm > maxBoundsDistKm) {
        return;
      }
    }

    const uid = String(Math.trunc(uidNum));
    const prev = candidateMap.get(uid);
    if (!prev || priorityBoost < prev.priorityBoost) {
      candidateMap.set(uid, {
        uid,
        distKm,
        priorityBoost,
        payload: prev?.payload ?? null,
      });
    }
  };

  for (const list of searchLists) {
    for (const item of list) {
      considerItem(item, 1);
    }
  }
  for (const item of boundsRows) {
    considerItem(item, 2);
  }

  const sortedCandidates = Array.from(candidateMap.values()).sort((a, b) => {
    if (Math.abs(a.distKm - b.distKm) > 0.1) {
      return a.distKm - b.distKm;
    }
    return a.priorityBoost - b.priorityBoost;
  });

  for (const candidate of sortedCandidates.slice(0, 4)) {
    if (candidate.payload) {
      return {kind: 'ok', payload: candidate.payload};
    }
    const feedRes = await fetchWaqiFeed(`@${candidate.uid}`, token);
    if (feedRes.kind === 'rate-limit') {
      return {kind: 'rate-limit', payload: null};
    }
    if (feedRes.kind === 'ok' && feedRes.payload) {
      return {kind: 'ok', payload: feedRes.payload};
    }
  }

  return {kind: 'no-data', payload: null};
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
  const state = sanitizeCityQuery(url.searchParams.get('state'));
  const country = sanitizeCityQuery(url.searchParams.get('country'));
  const countryCode = sanitizeCityQuery(url.searchParams.get('countryCode'))
    .toUpperCase()
    .slice(0, 2);
  const strictCity = url.searchParams.get('strictCity') === '1';
  const allowNearest = url.searchParams.get('allowNearest') === '1';
  const localAreas = parseCandidateList(url.searchParams.get('localArea'));
  const parentCities = parseCandidateList(url.searchParams.get('parentCity'));

  try {
    // 1. Explicit stationId (fall through cleanly if offline/missing when allowNearest=1)
    if (stationId !== null) {
      const stationFeed = await fetchWaqiFeed(`@${stationId}`, token);
      if (stationFeed.kind === 'rate-limit') {
        return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
      }
      if (stationFeed.kind === 'ok' && stationFeed.payload) {
        return jsonResponse(
          buildAqiSuccessBody(stationFeed.payload, lat, lon),
          200,
        );
      }
      if (!allowNearest || (!city && (lat === null || lon === null))) {
        if (stationFeed.kind === 'http-error') {
          return jsonResponse(
            {error: 'Unable to reach upstream AQI provider.'},
            502,
          );
        }
        return jsonResponse(
          {
            error:
              'Selected monitoring station AQI data is currently unavailable.',
          },
          404,
        );
      }
    }

    // 2. Destination AQI / City Lookup: (1) exact area/city -> (2) district/parent city -> (3) nearest if allowNearest=1
    if (strictCity && city && city.toLowerCase() !== 'here') {
      const cityResult = await findStrictCityStationFeed(
        [city],
        {
          country,
          state,
          countryCode,
          refLat: lat,
          refLon: lon,
          maxBoundsDistKm: 35,
        },
        token,
      );
      if (cityResult.kind === 'rate-limit') {
        return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
      }
      if (cityResult.kind === 'ok' && cityResult.payload) {
        return jsonResponse(
          {
            ...buildAqiSuccessBody(cityResult.payload, lat, lon),
            matchScope: 'exact',
          },
          200,
        );
      }
      if (parentCities.length > 0) {
        const parentResult = await findStrictCityStationFeed(
          parentCities,
          {
            country,
            state,
            countryCode,
            refLat: lat,
            refLon: lon,
            maxBoundsDistKm: 55,
          },
          token,
        );
        if (parentResult.kind === 'rate-limit') {
          return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
        }
        if (parentResult.kind === 'ok' && parentResult.payload) {
          return jsonResponse(
            {
              ...buildAqiSuccessBody(parentResult.payload, lat, lon),
              matchScope: 'district',
              matchedDistrict: parentCities[0],
            },
            200,
          );
        }
      }
      if (allowNearest) {
        if (lat !== null && lon !== null) {
          const nearestFallback = await findNearestValidStationFeed(
            lat,
            lon,
            token,
          );
          if (nearestFallback.kind === 'rate-limit') {
            return jsonResponse(
              {error: 'Upstream AQI rate limit reached.'},
              429,
            );
          }
          if (nearestFallback.kind === 'ok' && nearestFallback.payload) {
            return jsonResponse(
              {
                ...buildAqiSuccessBody(nearestFallback.payload, lat, lon),
                matchScope: 'nearest',
              },
              200,
            );
          }
        }
        for (const regionTerm of [state, country].filter(Boolean)) {
          const searchHits = await queryWaqiSearch(regionTerm, token);
          for (const item of searchHits.slice(0, 6)) {
            const uid = item?.uid;
            if (typeof uid !== 'number' || !Number.isFinite(uid) || uid <= 0) {
              continue;
            }
            const regionFeed = await fetchWaqiFeed(
              `@${Math.trunc(uid)}`,
              token,
            );
            if (regionFeed.kind === 'ok' && regionFeed.payload) {
              return jsonResponse(
                {
                  ...buildAqiSuccessBody(regionFeed.payload, lat, lon),
                  matchScope: 'nearest',
                },
                200,
              );
            }
          }
        }
      }
      return jsonResponse(
        {error: `No live AQI monitoring station data available for ${city}.`},
        404,
      );
    }

    // 3. Live GPS Coordinates: 3-tier hierarchy -> (1) exact area -> (2) parent city/district -> (3) nearest available
    if (lat !== null && lon !== null) {
      if (localAreas.length > 0 || parentCities.length > 0) {
        if (localAreas.length > 0) {
          const areaResult = await findStrictCityStationFeed(
            localAreas,
            {
              country,
              state,
              countryCode,
              refLat: lat,
              refLon: lon,
              maxBoundsDistKm: 25,
            },
            token,
          );
          if (areaResult.kind === 'rate-limit') {
            return jsonResponse(
              {error: 'Upstream AQI rate limit reached.'},
              429,
            );
          }
          if (areaResult.kind === 'ok' && areaResult.payload) {
            return jsonResponse(
              {
                ...buildAqiSuccessBody(areaResult.payload, lat, lon),
                matchScope: 'exact',
              },
              200,
            );
          }
        }

        if (parentCities.length > 0) {
          const parentResult = await findStrictCityStationFeed(
            parentCities,
            {
              country,
              state,
              countryCode,
              refLat: lat,
              refLon: lon,
              maxBoundsDistKm: 55,
            },
            token,
          );
          if (parentResult.kind === 'rate-limit') {
            return jsonResponse(
              {error: 'Upstream AQI rate limit reached.'},
              429,
            );
          }
          if (parentResult.kind === 'ok' && parentResult.payload) {
            return jsonResponse(
              {
                ...buildAqiSuccessBody(parentResult.payload, lat, lon),
                matchScope: 'district',
                matchedDistrict: parentCities[0],
              },
              200,
            );
          }
        }

        // Tier 3: neither local area nor parent city/district has live data -> nearest available station
        const nearestFallback = await findNearestValidStationFeed(
          lat,
          lon,
          token,
        );
        if (nearestFallback.kind === 'rate-limit') {
          return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
        }
        if (nearestFallback.kind === 'ok' && nearestFallback.payload) {
          return jsonResponse(
            {
              ...buildAqiSuccessBody(nearestFallback.payload, lat, lon),
              matchScope: 'nearest',
            },
            200,
          );
        }

        return jsonResponse(
          {
            error: 'No live AQI monitoring data is currently available nearby.',
          },
          404,
        );
      }

      // Bare lat/lon fallback: try geo feed, then nearest available within bounds
      const primaryFeed = await fetchWaqiFeed(`geo:${lat};${lon}`, token);
      if (primaryFeed.kind === 'rate-limit') {
        return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
      }
      if (primaryFeed.kind === 'ok' && primaryFeed.payload) {
        return jsonResponse(
          {
            ...buildAqiSuccessBody(primaryFeed.payload, lat, lon),
            matchScope: 'exact',
          },
          200,
        );
      }
      const nearestValid = await findNearestValidStationFeed(lat, lon, token);
      if (nearestValid.kind === 'ok' && nearestValid.payload) {
        return jsonResponse(
          {
            ...buildAqiSuccessBody(nearestValid.payload, lat, lon),
            matchScope: 'nearest',
          },
          200,
        );
      }
      return jsonResponse(
        {error: 'No live AQI monitoring station available for this location.'},
        404,
      );
    }

    // 4. Plain ?city= query
    if (city && city.toLowerCase() !== 'here') {
      const cityResult = await findStrictCityStationFeed(
        [city],
        {country, state, countryCode, maxBoundsDistKm: 35},
        token,
      );
      if (cityResult.kind === 'rate-limit') {
        return jsonResponse({error: 'Upstream AQI rate limit reached.'}, 429);
      }
      if (cityResult.kind !== 'ok' || !cityResult.payload) {
        return jsonResponse(
          {error: `No live AQI monitoring station data available for ${city}.`},
          404,
        );
      }
      return jsonResponse(buildAqiSuccessBody(cityResult.payload), 200);
    }

    return jsonResponse(
      {error: 'Provide valid lat/lon coordinates or a valid city query.'},
      400,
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
      if (request.method === 'GET' && path === '/stations') {
        return await handleStationsLookup(request, url, env);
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
      if (
        request.method === 'POST' &&
        path === '/auth/forgot-password/verify'
      ) {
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

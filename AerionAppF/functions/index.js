/* eslint-env node */
const {onRequest} = require('firebase-functions/v2/https');
const {defineSecret} = require('firebase-functions/params');

const waqiApiToken = defineSecret('WAQI_API_TOKEN');

const WAQI_FEED_BASE = 'https://api.waqi.info/feed';
const UPSTREAM_TIMEOUT_MS = 10000;
const RATE_LIMIT_WINDOW_MS = 10 * 60 * 1000;
const RATE_LIMIT_MAX_REQUESTS = 60;

// Ephemeral in-memory rate-limit bucket (not AQI cache; WAQI terms prohibit caching/archiving AQI data)
const requestBuckets = new Map();

function checkRateLimit(clientKey) {
  const now = Date.now();
  const current = requestBuckets.get(clientKey);
  if (!current || current.resetAt <= now) {
    requestBuckets.set(clientKey, {
      count: 1,
      resetAt: now + RATE_LIMIT_WINDOW_MS,
    });
    return true;
  }
  if (current.count >= RATE_LIMIT_MAX_REQUESTS) {
    return false;
  }
  current.count += 1;
  return true;
}

function parseFiniteCoordinate(raw, min, max) {
  if (typeof raw !== 'string' || !raw.trim()) {
    return null;
  }
  const num = Number(raw.trim());
  if (!Number.isFinite(num) || num < min || num > max) {
    return null;
  }
  // Round to 3 decimal places (~110m city-level precision) before upstream lookup; never log coordinates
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

exports.waqiAqiProxy = onRequest(
  {
    secrets: [waqiApiToken],
    cors: false,
    maxInstances: 5,
  },
  async (req, res) => {
    res.set('Cache-Control', 'no-store, no-cache, must-revalidate, private');

    if (req.method !== 'GET') {
      res.status(405).json({error: 'Method not allowed.'});
      return;
    }

    const clientIp =
      (req.headers['x-forwarded-for'] || '').toString().split(',')[0].trim() ||
      req.ip ||
      'unknown';
    if (!checkRateLimit(clientIp)) {
      res.status(429).json({
        error: 'Rate limit exceeded. Please wait before refreshing AQI again.',
      });
      return;
    }

    const token = (waqiApiToken.value() || '').trim();
    if (!token) {
      res.status(503).json({error: 'AQI provider secret is not configured.'});
      return;
    }

    const stationId = parseStationId(req.query.stationId);
    const lat = parseFiniteCoordinate(req.query.lat, -90, 90);
    const lon = parseFiniteCoordinate(req.query.lon, -180, 180);
    const city = sanitizeCityQuery(req.query.city);

    let feedPath = '';
    if (stationId !== null) {
      feedPath = `@${stationId}`;
    } else if (lat !== null && lon !== null) {
      feedPath = `geo:${lat};${lon}`;
    } else if (city && city.toLowerCase() !== 'here') {
      feedPath = encodeURIComponent(city);
    } else {
      res.status(400).json({
        error: 'Provide valid lat/lon coordinates or a valid city query.',
      });
      return;
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), UPSTREAM_TIMEOUT_MS);

    try {
      const upstreamUrl = `${WAQI_FEED_BASE}/${feedPath}/?token=${encodeURIComponent(token)}`;
      const upstreamRes = await fetch(upstreamUrl, {
        method: 'GET',
        signal: controller.signal,
        headers: {Accept: 'application/json'},
      });

      if (upstreamRes.status === 429) {
        res.status(429).json({error: 'Upstream AQI rate limit reached.'});
        return;
      }
      if (!upstreamRes.ok) {
        res.status(502).json({error: 'Unable to reach upstream AQI provider.'});
        return;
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
        res.status(404).json({
          error: 'No nearby AQI monitoring station data available.',
        });
        return;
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

      res.status(200).json({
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
      });
    } catch (err) {
      if (err && err.name === 'AbortError') {
        res.status(504).json({error: 'AQI upstream request timed out.'});
        return;
      }
      res.status(502).json({error: 'Unable to retrieve AQI reading.'});
    } finally {
      clearTimeout(timer);
    }
  },
);

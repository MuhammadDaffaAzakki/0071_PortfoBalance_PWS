const FRANKFURTER_URL = 'https://api.frankfurter.app/latest?from=USD&to=IDR';
const CACHE_TTL_MS = 60 * 60 * 1000; // 1 jam
const REQUEST_TIMEOUT_MS = 5000;
const FALLBACK_RATE = Number(process.env.USD_IDR_FALLBACK_RATE) || 16000;

let cachedRate = null;
let cacheExpiresAt = 0;

const getUsdToIdrRate = async () => {
  const now = Date.now();

  if (cachedRate && now < cacheExpiresAt) {
    return { ...cachedRate };
  }

  const controller = new AbortController();
  const timeoutId = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

  try {
    const response = await fetch(FRANKFURTER_URL, {
      method: 'GET',
      signal: controller.signal,
      headers: { Accept: 'application/json' }
    });

    if (!response.ok) {
      throw new Error(`Frankfurter API merespons dengan status ${response.status}`);
    }

    const payload = await response.json();
    const rate = Number(payload?.rates?.IDR);

    if (!Number.isFinite(rate) || rate <= 0) {
      throw new Error('Data kurs IDR dari Frankfurter API tidak valid.');
    }

    const result = {
      base: 'USD',
      target: 'IDR',
      rate: Number(rate.toFixed(2)),
      date: payload.date || new Date().toISOString().slice(0, 10),
      is_fallback: false
    };

    cachedRate = result;
    cacheExpiresAt = now + CACHE_TTL_MS;

    return { ...result };
  } catch (err) {
    console.warn(`[exchangeRateService] Gagal memuat kurs Frankfurter (${err.message}). Menggunakan kurs fallback ${FALLBACK_RATE}.`);

    return {
      base: 'USD',
      target: 'IDR',
      rate: FALLBACK_RATE,
      date: new Date().toISOString().slice(0, 10),
      is_fallback: true
    };
  } finally {
    clearTimeout(timeoutId);
  }
};

const clearCache = () => {
  cachedRate = null;
  cacheExpiresAt = 0;
};

module.exports = {
  getUsdToIdrRate,
  clearCache
};

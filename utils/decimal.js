const TEN = 10n;

const expandScientificNotation = (raw) => {
  const match = /^([+-]?)(\d+)(?:\.(\d+))?[eE]([+-]?\d+)$/.exec(raw);
  if (!match) {
    return raw;
  }

  const sign = match[1];
  const intPart = match[2];
  const fracPart = match[3] || '';
  const exponent = parseInt(match[4], 10);
  const digits = intPart + fracPart;
  const decimalPos = intPart.length + exponent;

  if (decimalPos <= 0) {
    return `${sign}0.${'0'.repeat(-decimalPos)}${digits}`;
  }
  if (decimalPos >= digits.length) {
    return `${sign}${digits}${'0'.repeat(decimalPos - digits.length)}`;
  }
  return `${sign}${digits.slice(0, decimalPos)}.${digits.slice(decimalPos)}`;
};

/**
 * Mengonversi angka/string desimal menjadi BigInt berskala 10^scale secara eksak.
 * Mengembalikan null bila format tidak valid atau memiliki lebih dari `scale` digit desimal.
 */
const parseScaled = (value, scale) => {
  if (value === undefined || value === null) {
    return null;
  }

  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      return null;
    }
  } else if (typeof value === 'bigint') {
    return value * (TEN ** BigInt(scale));
  } else if (typeof value !== 'string') {
    return null;
  }

  let text = String(value).trim();
  if (text === '') {
    return null;
  }

  text = expandScientificNotation(text);

  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) {
    return null;
  }

  const sign = match[1] === '-' ? -1n : 1n;
  const intPart = match[2];
  let fracPart = match[3] || '';

  // Hapus nol di belakang koma agar "10.500" tetap valid pada scale 2
  fracPart = fracPart.replace(/0+$/, '');
  if (fracPart.length > scale) {
    return null;
  }

  const paddedFrac = fracPart.padEnd(scale, '0');
  const combined = BigInt(intPart + paddedFrac);
  return combined === 0n ? 0n : sign * combined;
};

/**
 * Pembulatan half-up dari nilai berskala tertentu saat dibagi divisor positif.
 */
const divRoundHalfUp = (numerator, divisor) => {
  const isNegative = (numerator < 0n) !== (divisor < 0n);
  const absNum = numerator < 0n ? -numerator : numerator;
  const absDiv = divisor < 0n ? -divisor : divisor;
  const quotient = absNum / absDiv;
  const remainder = absNum % absDiv;
  const rounded = remainder * 2n >= absDiv ? quotient + 1n : quotient;
  if (rounded === 0n) return 0n;
  return isNegative ? -rounded : rounded;
};

/**
 * Mengonversi angka/string desimal menjadi BigInt berskala 10^scale dengan pembulatan half-up.
 */
const toScaledRounded = (value, scale) => {
  if (value === undefined || value === null) return 0n;
  if (typeof value === 'bigint') return value * (TEN ** BigInt(scale));
  if (typeof value === 'number' && !Number.isFinite(value)) return 0n;

  let text = String(value).trim();
  if (text === '') return 0n;

  text = expandScientificNotation(text);
  const match = /^([+-]?)(\d+)(?:\.(\d+))?$/.exec(text);
  if (!match) return 0n;

  const isNegative = match[1] === '-';
  const intPart = match[2];
  const fracPart = match[3] || '';

  if (fracPart.length <= scale) {
    const val = BigInt(intPart + fracPart.padEnd(scale, '0'));
    return isNegative && val !== 0n ? -val : val;
  }

  const kept = fracPart.slice(0, scale);
  const nextDigit = Number(fracPart[scale]);
  let val = BigInt(intPart + kept);
  if (nextDigit >= 5) {
    val += 1n;
  }
  return isNegative && val !== 0n ? -val : val;
};

/**
 * Memformat BigInt berskala 10^scale menjadi string desimal tepat.
 */
const formatScaled = (value, scale) => {
  const isNegative = value < 0n;
  const absVal = isNegative ? -value : value;
  const digits = absVal.toString().padStart(scale + 1, '0');
  const sign = isNegative ? '-' : '';
  if (scale === 0) {
    return `${sign}${digits}`;
  }
  return `${sign}${digits.slice(0, -scale)}.${digits.slice(-scale)}`;
};

const scaledToNumber = (value, scale) => Number(formatScaled(value, scale));

/**
 * Perkalian eksak units (skala 6) * pricePerUnit (skala 2) -> total sen (skala 2) dengan half-up.
 */
const mulUnitsByPriceToCents = (unitsMicro, priceCents) => {
  return divRoundHalfUp(unitsMicro * priceCents, 1000000n);
};

/**
 * Mengembalikan tanggal hari ini (YYYY-MM-DD) menurut zona waktu WIB (UTC+7).
 */
const getTodayWib = (now = new Date()) => {
  const wibTime = new Date(now.getTime() + 7 * 60 * 60 * 1000);
  return wibTime.toISOString().slice(0, 10);
};

/**
 * Memvalidasi ID sebagai bilangan bulat positif ketat.
 */
const parsePositiveInt = (value) => {
  if (typeof value === 'number') {
    return Number.isInteger(value) && value > 0 ? value : null;
  }
  if (typeof value === 'string') {
    const trimmed = value.trim();
    if (!/^\d+$/.test(trimmed)) return null;
    const parsed = Number(trimmed);
    return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : null;
  }
  return null;
};

module.exports = {
  parseScaled,
  divRoundHalfUp,
  toScaledRounded,
  formatScaled,
  scaledToNumber,
  mulUnitsByPriceToCents,
  getTodayWib,
  parsePositiveInt
};

const MAX_FAILED_ATTEMPTS = Number(process.env.LOGIN_MAX_ATTEMPTS) || 5;
const LOCKOUT_DURATION_MS = Number(process.env.LOGIN_LOCKOUT_MS) || 15 * 60 * 1000; // 15 menit

const failedAttempts = new Map();

const cleanupExpired = (now) => {
  for (const [key, entry] of failedAttempts.entries()) {
    if (entry.lockedUntil && now >= entry.lockedUntil) {
      failedAttempts.delete(key);
    }
  }
};

const getLockStatus = (email, now = Date.now()) => {
  cleanupExpired(now);
  const key = String(email || '').trim().toLowerCase();
  const entry = failedAttempts.get(key);

  if (!entry || !entry.lockedUntil) {
    return { locked: false, retryAfterSeconds: 0 };
  }

  if (now < entry.lockedUntil) {
    return {
      locked: true,
      retryAfterSeconds: Math.ceil((entry.lockedUntil - now) / 1000)
    };
  }

  failedAttempts.delete(key);
  return { locked: false, retryAfterSeconds: 0 };
};

const recordFailure = (email, now = Date.now()) => {
  const key = String(email || '').trim().toLowerCase();
  const current = failedAttempts.get(key);
  const nextCount = current && (!current.lockedUntil || now < current.lockedUntil)
    ? current.count + 1
    : 1;

  const entry = {
    count: nextCount,
    lockedUntil: nextCount >= MAX_FAILED_ATTEMPTS ? now + LOCKOUT_DURATION_MS : null
  };

  failedAttempts.set(key, entry);
  return entry;
};

const resetAttempts = (email) => {
  const key = String(email || '').trim().toLowerCase();
  failedAttempts.delete(key);
};

const clearAll = () => {
  failedAttempts.clear();
};

module.exports = {
  MAX_FAILED_ATTEMPTS,
  LOCKOUT_DURATION_MS,
  getLockStatus,
  recordFailure,
  resetAttempts,
  clearAll
};

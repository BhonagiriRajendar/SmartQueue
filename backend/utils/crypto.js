const crypto = require('crypto');

/**
 * Generate a cryptographically secure random hex string.
 * Used for QR secret tokens — opaque, non-guessable, contains no PII.
 * @param {number} bytes - Number of random bytes (default 32 → 64 hex chars)
 * @returns {string} Hex string
 */
function generateSecureToken(bytes = 32) {
  return crypto.randomBytes(bytes).toString('hex');
}

/**
 * Generate a short alphanumeric ID (for display purposes only, NOT for QR secrets).
 * @param {number} length
 * @returns {string}
 */
function generateShortId(length = 8) {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // Excludes ambiguous chars (0,O,I,1)
  let result = '';
  const randomBytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    result += chars[randomBytes[i] % chars.length];
  }
  return result;
}

/**
 * Constant-time string comparison to prevent timing attacks.
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
function safeCompare(a, b) {
  if (typeof a !== 'string' || typeof b !== 'string') return false;
  if (a.length !== b.length) {
    // Still perform comparison to avoid timing leak on length
    crypto.timingSafeEqual(Buffer.alloc(1), Buffer.alloc(1));
    return false;
  }
  return crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
}

module.exports = { generateSecureToken, generateShortId, safeCompare };

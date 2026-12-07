const rateLimit = require('express-rate-limit');
const { error } = require('../utils/responseHelper');

/**
 * General API rate limiter for authenticated staff routes.
 */
const apiLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10), // 15 minutes
  max: parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return error(res, 'Too many requests. Please try again later.', 429);
  },
});

/**
 * Public rate limiter — slightly more lenient for patient-facing endpoints.
 */
const publicLimiter = rateLimit({
  windowMs: parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
  max: parseInt(process.env.PUBLIC_RATE_LIMIT_MAX || '200', 10),
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return error(res, 'Too many requests. Please try again later.', 429);
  },
});

/**
 * Strict rate limiter for authentication endpoints.
 */
const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000, // 15 minutes
  max: 10,
  standardHeaders: true,
  legacyHeaders: false,
  handler: (req, res) => {
    return error(res, 'Too many login attempts. Please try again in 15 minutes.', 429);
  },
  skipSuccessfulRequests: true,
});

module.exports = { apiLimiter, publicLimiter, authLimiter };

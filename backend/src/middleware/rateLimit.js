const rateLimit = require('express-rate-limit');
const env = require('../config/env');

const commonOptions = {
  windowMs: env.rateLimitWindowMs,
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  handler: (req, res) => res.status(429).json({
    success: false,
    message: 'Too many requests. Please try again later.',
  }),
};

const apiLimiter = rateLimit({ ...commonOptions, limit: env.rateLimitMax });
const authLimiter = rateLimit({ ...commonOptions, limit: 10 });
const publicLimiter = rateLimit({ ...commonOptions, limit: env.publicRateLimitMax });

module.exports = { apiLimiter, authLimiter, publicLimiter };
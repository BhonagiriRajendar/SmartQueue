const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const requireAuth = asyncHandler(async (req, res, next) => {
  const [scheme, token] = (req.get('authorization') || '').split(' ');
  if (scheme !== 'Bearer' || !token) throw ApiError.unauthorized();

  let claims;
  try {
    claims = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
  } catch {
    throw ApiError.unauthorized('Invalid or expired access token');
  }
  if (claims.type !== 'access' || !claims.sub) {
    throw ApiError.unauthorized('Invalid access token');
  }

  const [rows] = await pool.execute(
    'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
    [claims.sub],
  );
  const user = rows[0];
  if (!user || !user.is_active) throw ApiError.unauthorized('Staff account is inactive');
  req.user = user;
  next();
});

module.exports = { requireAuth };
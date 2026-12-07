const jwt = require('jsonwebtoken');
const { unauthorized } = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * Verifies the JWT access token from Authorization header.
 * Sets req.user = { id, email, role, name } on success.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return unauthorized(res, 'No token provided');
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
      name: decoded.name,
    };
    next();
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return unauthorized(res, 'Token expired');
    }
    logger.warn(`JWT verification failed: ${err.message}`);
    return unauthorized(res, 'Invalid token');
  }
}

/**
 * Optional auth — sets req.user if valid token is present, but doesn't require it.
 * Used for public endpoints that have different behavior for authenticated staff.
 */
function optionalAuth(req, res, next) {
  const authHeader = req.headers['authorization'];

  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    req.user = null;
    return next();
  }

  const token = authHeader.split(' ')[1];

  try {
    const decoded = jwt.verify(token, process.env.JWT_SECRET);
    req.user = {
      id: decoded.id,
      email: decoded.email,
      role: decoded.role,
      name: decoded.name,
    };
  } catch {
    req.user = null;
  }

  next();
}

module.exports = { authenticate, optionalAuth };

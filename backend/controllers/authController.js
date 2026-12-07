const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const { success, unauthorized, badRequest, notFound } = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * Helper to generate JWT access token
 */
function generateAccessToken(payload) {
  return jwt.sign(payload, process.env.JWT_SECRET, {
    expiresIn: process.env.JWT_EXPIRES_IN || '8h',
  });
}

/**
 * Helper to generate JWT refresh token
 */
function generateRefreshToken(payload) {
  const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
  return jwt.sign(payload, secret, {
    expiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  });
}

/**
 * POST /api/auth/login
 */
async function login(req, res, next) {
  const { email, password } = req.body;

  try {
    const [rows] = await pool.query(
      `SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ?`,
      [email]
    );

    if (!rows.length) {
      return unauthorized(res, 'Invalid email or password');
    }

    const user = rows[0];

    if (!user.is_active) {
      return unauthorized(res, 'Your account is deactivated. Please contact an administrator.');
    }

    const isMatch = await bcrypt.compare(password, user.password_hash);
    if (!isMatch) {
      return unauthorized(res, 'Invalid email or password');
    }

    // Update last_login_at
    await pool.query(`UPDATE users SET last_login_at = NOW() WHERE id = ?`, [user.id]);

    // Check if user is a doctor and get linked doctor_id
    let doctorId = null;
    if (user.role === 'doctor') {
      const [doctorRows] = await pool.query(`SELECT id FROM doctors WHERE user_id = ?`, [user.id]);
      if (doctorRows.length > 0) {
        doctorId = doctorRows[0].id;
      }
    }

    const tokenPayload = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      doctorId,
    };

    const accessToken = generateAccessToken(tokenPayload);
    const refreshToken = generateRefreshToken({ id: user.id });

    return success(
      res,
      {
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          doctorId,
        },
        token: accessToken,
        refreshToken,
      },
      'Login successful'
    );
  } catch (err) {
    logger.error(`Login error: ${err.message}`);
    return next(err);
  }
}

/**
 * POST /api/auth/logout
 */
async function logout(req, res) {
  // In stateless JWT, client deletes token; server confirms logout
  return success(res, null, 'Logged out successfully');
}

/**
 * GET /api/auth/me
 */
async function getMe(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT id, name, email, role, is_active, last_login_at, created_at FROM users WHERE id = ?`,
      [req.user.id]
    );

    if (!rows.length) {
      return notFound(res, 'User not found');
    }

    const user = rows[0];

    let doctorId = null;
    let specialization = null;
    let queuePaused = false;
    let isAvailable = true;

    if (user.role === 'doctor') {
      const [doctorRows] = await pool.query(
        `SELECT id, specialization, is_available, queue_paused FROM doctors WHERE user_id = ?`,
        [user.id]
      );
      if (doctorRows.length > 0) {
        doctorId = doctorRows[0].id;
        specialization = doctorRows[0].specialization;
        isAvailable = Boolean(doctorRows[0].is_available);
        queuePaused = Boolean(doctorRows[0].queue_paused);
      }
    }

    return success(
      res,
      {
        ...user,
        doctorId,
        specialization,
        isAvailable,
        queuePaused,
      },
      'User profile retrieved successfully'
    );
  } catch (err) {
    logger.error(`getMe error: ${err.message}`);
    return next(err);
  }
}

/**
 * POST /api/auth/refresh
 */
async function refresh(req, res, next) {
  const { refreshToken } = req.body;

  if (!refreshToken) {
    return badRequest(res, 'Refresh token is required');
  }

  try {
    const secret = process.env.JWT_REFRESH_SECRET || process.env.JWT_SECRET;
    const decoded = jwt.verify(refreshToken, secret);

    const [rows] = await pool.query(
      `SELECT id, name, email, role, is_active FROM users WHERE id = ?`,
      [decoded.id]
    );

    if (!rows.length || !rows[0].is_active) {
      return unauthorized(res, 'User account is invalid or inactive');
    }

    const user = rows[0];

    let doctorId = null;
    if (user.role === 'doctor') {
      const [doctorRows] = await pool.query(`SELECT id FROM doctors WHERE user_id = ?`, [user.id]);
      if (doctorRows.length > 0) {
        doctorId = doctorRows[0].id;
      }
    }

    const tokenPayload = {
      id: user.id,
      email: user.email,
      role: user.role,
      name: user.name,
      doctorId,
    };

    const newAccessToken = generateAccessToken(tokenPayload);

    return success(
      res,
      {
        token: newAccessToken,
      },
      'Token refreshed successfully'
    );
  } catch (err) {
    logger.warn(`Token refresh failed: ${err.message}`);
    return unauthorized(res, 'Invalid or expired refresh token');
  }
}

module.exports = {
  login,
  logout,
  getMe,
  refresh,
};

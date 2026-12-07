const bcrypt = require('bcrypt');
const jwt = require('jsonwebtoken');
const crypto = require('crypto');
const pool = require('../config/db');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { hashToken } = require('../utils/crypto');
const asyncHandler = require('../utils/asyncHandler');

function createAccessToken(user) {
  return jwt.sign({ type: 'access' }, env.jwtSecret, {
    subject: String(user.id),
    expiresIn: env.jwtExpiresIn,
    algorithm: 'HS256',
  });
}

function createRefreshToken(userId, jti) {
  return jwt.sign({ type: 'refresh', jti }, env.jwtRefreshSecret, {
    subject: String(userId),
    expiresIn: env.jwtRefreshExpiresIn,
    algorithm: 'HS256',
  });
}

async function saveRefreshToken(userId, token, jti, connection = pool) {
  const decoded = jwt.decode(token);
  await connection.execute(
    'INSERT INTO refresh_tokens (user_id, jti, token_hash, expires_at) VALUES (?, ?, ?, FROM_UNIXTIME(?))',
    [userId, jti, hashToken(token), decoded.exp],
  );
}

const login = asyncHandler(async (req, res) => {
  const email = req.body.email.toLowerCase();
  const [rows] = await pool.execute(
    'SELECT id, name, email, password_hash, role, is_active FROM users WHERE email = ? LIMIT 1',
    [email],
  );
  const user = rows[0];
  if (!user || !user.is_active || !(await bcrypt.compare(req.body.password, user.password_hash))) {
    throw ApiError.unauthorized('Email or password is incorrect');
  }

  const jti = crypto.randomUUID();
  const refreshToken = createRefreshToken(user.id, jti);
  await saveRefreshToken(user.id, refreshToken, jti);
  await pool.execute('UPDATE users SET last_login_at = NOW() WHERE id = ?', [user.id]);

  const publicUser = { id: user.id, name: user.name, email: user.email, role: user.role };
  res.json({
    success: true,
    data: {
      user: publicUser,
      accessToken: createAccessToken(user),
      refreshToken,
    },
  });
});

const refresh = asyncHandler(async (req, res) => {
  const token = req.body.refreshToken;
  if (typeof token !== 'string' || token.length > 4096) {
    throw ApiError.unauthorized('A valid refresh token is required');
  }
  let claims;
  try {
    claims = jwt.verify(token, env.jwtRefreshSecret, { algorithms: ['HS256'] });
  } catch {
    throw ApiError.unauthorized('Refresh token is invalid or expired');
  }
  if (claims.type !== 'refresh' || !claims.sub || !claims.jti) {
    throw ApiError.unauthorized('Refresh token is invalid');
  }

  const connection = await pool.getConnection();
  let nextRefresh;
  let user;
  try {
    await connection.beginTransaction();
    const [sessions] = await connection.execute(
      `SELECT id, user_id, revoked_at, expires_at FROM refresh_tokens
       WHERE jti = ? AND token_hash = ? LIMIT 1 FOR UPDATE`,
      [claims.jti, hashToken(token)],
    );
    const session = sessions[0];
    if (!session || session.revoked_at || new Date(session.expires_at) <= new Date()) {
      throw ApiError.unauthorized('Refresh token is no longer active');
    }
    const [users] = await connection.execute(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ? LIMIT 1',
      [session.user_id],
    );
    user = users[0];
    if (!user || !user.is_active) throw ApiError.unauthorized('Staff account is inactive');

    await connection.execute('UPDATE refresh_tokens SET revoked_at = NOW() WHERE id = ?', [session.id]);
    const jti = crypto.randomUUID();
    nextRefresh = createRefreshToken(user.id, jti);
    await saveRefreshToken(user.id, nextRefresh, jti, connection);
    await connection.commit();
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }

  res.json({
    success: true,
    data: { accessToken: createAccessToken(user), refreshToken: nextRefresh },
  });
});

const me = asyncHandler(async (req, res) => {
  res.json({ success: true, data: req.user });
});

const logout = asyncHandler(async (req, res) => {
  await pool.execute(
    'UPDATE refresh_tokens SET revoked_at = NOW() WHERE user_id = ? AND revoked_at IS NULL',
    [req.user.id],
  );
  res.json({ success: true, data: { logged_out: true } });
});

module.exports = { login, refresh, me, logout, createAccessToken };
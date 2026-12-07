const bcrypt = require('bcrypt');
const pool = require('../config/db');
const responseHelper = require('../utils/responseHelper');
const logger = require('../utils/logger');

const VALID_ROLES = ['admin', 'receptionist', 'doctor'];

/**
 * List all staff users (excludes password_hash).
 * Supports filtering by ?role=, ?search= (name/email), and ?is_active=.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getUsers(req, res, next) {
  try {
    const { role, search, is_active } = req.query;

    let query = `
      SELECT id, name, email, role, is_active, last_login_at, created_at, updated_at
      FROM users
      WHERE 1=1
    `;
    const params = [];

    if (role && VALID_ROLES.includes(role)) {
      query += ' AND role = ?';
      params.push(role);
    }

    if (is_active !== undefined) {
      query += ' AND is_active = ?';
      params.push(is_active === 'true' || is_active === '1' ? 1 : 0);
    }

    if (search && search.trim()) {
      query += ' AND (name LIKE ? OR email LIKE ?)';
      const term = `%${search.trim()}%`;
      params.push(term, term);
    }

    query += ' ORDER BY created_at DESC';

    const [users] = await pool.query(query, params);

    // Format boolean is_active
    const formatted = users.map((u) => ({
      ...u,
      is_active: Boolean(u.is_active),
    }));

    return responseHelper.success(res, formatted, 'Users retrieved successfully');
  } catch (err) {
    logger.error(`getUsers error: ${err.message}`);
    next(err);
  }
}

/**
 * Create a new staff account.
 * Hashes password with bcrypt(10) and validates required fields & role.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function createUser(req, res, next) {
  try {
    const { name, email, password, role } = req.body;

    if (!name || !name.trim()) {
      return responseHelper.badRequest(res, 'Name is required');
    }

    if (!email || !email.trim()) {
      return responseHelper.badRequest(res, 'Email is required');
    }

    const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    if (!emailRegex.test(email.trim())) {
      return responseHelper.badRequest(res, 'Valid email is required');
    }

    if (!password || password.length < 6) {
      return responseHelper.badRequest(res, 'Password must be at least 6 characters');
    }

    if (!role || !VALID_ROLES.includes(role)) {
      return responseHelper.badRequest(
        res,
        `Role must be one of: ${VALID_ROLES.join(', ')}`
      );
    }

    const normalizedEmail = email.toLowerCase().trim();

    // Check if email already exists
    const [existing] = await pool.query(
      'SELECT id FROM users WHERE email = ?',
      [normalizedEmail]
    );

    if (existing.length > 0) {
      return responseHelper.badRequest(res, 'A user with this email already exists');
    }

    // Hash password with bcrypt salt rounds = 10
    const passwordHash = await bcrypt.hash(password, 10);

    const [result] = await pool.query(
      `INSERT INTO users (name, email, password_hash, role, is_active)
       VALUES (?, ?, ?, ?, TRUE)`,
      [name.trim(), normalizedEmail, passwordHash, role]
    );

    const [newUser] = await pool.query(
      `SELECT id, name, email, role, is_active, created_at
       FROM users WHERE id = ?`,
      [result.insertId]
    );

    logger.info(`User created: ${normalizedEmail} (Role: ${role}, ID: ${result.insertId}) by Admin ID: ${req.user?.id}`);

    return responseHelper.created(
      res,
      {
        ...newUser[0],
        is_active: Boolean(newUser[0].is_active),
      },
      'User created successfully'
    );
  } catch (err) {
    logger.error(`createUser error: ${err.message}`);
    next(err);
  }
}

/**
 * Update staff user details.
 * Supports updating name, email, role, is_active, and password.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function updateUser(req, res, next) {
  try {
    const { id } = req.params;
    const userId = parseInt(id, 10);

    if (isNaN(userId)) {
      return responseHelper.badRequest(res, 'Invalid user ID');
    }

    const [existing] = await pool.query(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ?',
      [userId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'User not found');
    }

    const currentUser = existing[0];
    const { name, email, role, is_active, password } = req.body;

    const updates = [];
    const values = [];

    if (name !== undefined) {
      if (!name.trim()) {
        return responseHelper.badRequest(res, 'Name cannot be empty');
      }
      updates.push('name = ?');
      values.push(name.trim());
    }

    if (email !== undefined) {
      const normalizedEmail = email.toLowerCase().trim();
      const emailRegex = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
      if (!emailRegex.test(normalizedEmail)) {
        return responseHelper.badRequest(res, 'Valid email is required');
      }

      if (normalizedEmail !== currentUser.email) {
        const [duplicate] = await pool.query(
          'SELECT id FROM users WHERE email = ? AND id != ?',
          [normalizedEmail, userId]
        );
        if (duplicate.length > 0) {
          return responseHelper.badRequest(res, 'Email is already in use by another user');
        }
      }
      updates.push('email = ?');
      values.push(normalizedEmail);
    }

    if (role !== undefined) {
      if (!VALID_ROLES.includes(role)) {
        return responseHelper.badRequest(res, `Role must be one of: ${VALID_ROLES.join(', ')}`);
      }
      // Prevent changing own role if current admin
      if (req.user && req.user.id === userId && role !== 'admin') {
        return responseHelper.badRequest(res, 'Cannot change your own role away from admin');
      }
      updates.push('role = ?');
      values.push(role);
    }

    if (is_active !== undefined) {
      const activeBool = Boolean(is_active);
      // Prevent deactivating own account
      if (req.user && req.user.id === userId && !activeBool) {
        return responseHelper.badRequest(res, 'Cannot deactivate your own account');
      }
      updates.push('is_active = ?');
      values.push(activeBool ? 1 : 0);
    }

    if (password !== undefined && password !== '') {
      if (password.length < 6) {
        return responseHelper.badRequest(res, 'Password must be at least 6 characters');
      }
      const passwordHash = await bcrypt.hash(password, 10);
      updates.push('password_hash = ?');
      values.push(passwordHash);
    }

    if (updates.length === 0) {
      return responseHelper.badRequest(res, 'No fields to update provided');
    }

    values.push(userId);
    await pool.query(
      `UPDATE users SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    const [updatedUser] = await pool.query(
      'SELECT id, name, email, role, is_active, last_login_at, created_at, updated_at FROM users WHERE id = ?',
      [userId]
    );

    logger.info(`User ID ${userId} updated by Admin ID: ${req.user?.id}`);

    return responseHelper.success(
      res,
      {
        ...updatedUser[0],
        is_active: Boolean(updatedUser[0].is_active),
      },
      'User updated successfully'
    );
  } catch (err) {
    logger.error(`updateUser error: ${err.message}`);
    next(err);
  }
}

/**
 * Soft delete a user by setting is_active = false.
 * Prevents admins from deactivating their own account.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function deleteUser(req, res, next) {
  try {
    const { id } = req.params;
    const userId = parseInt(id, 10);

    if (isNaN(userId)) {
      return responseHelper.badRequest(res, 'Invalid user ID');
    }

    if (req.user && req.user.id === userId) {
      return responseHelper.badRequest(res, 'Cannot deactivate your own account');
    }

    const [existing] = await pool.query(
      'SELECT id, is_active FROM users WHERE id = ?',
      [userId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'User not found');
    }

    await pool.query('UPDATE users SET is_active = FALSE WHERE id = ?', [userId]);

    logger.info(`User ID ${userId} deactivated by Admin ID: ${req.user?.id}`);

    return responseHelper.success(res, null, 'User deactivated successfully');
  } catch (err) {
    logger.error(`deleteUser error: ${err.message}`);
    next(err);
  }
}

/**
 * Admin reset of any user's password.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function resetUserPassword(req, res, next) {
  try {
    const { id } = req.params;
    const userId = parseInt(id, 10);

    if (isNaN(userId)) {
      return responseHelper.badRequest(res, 'Invalid user ID');
    }

    const newPassword = req.body.new_password || req.body.password;

    if (!newPassword || newPassword.length < 6) {
      return responseHelper.badRequest(res, 'New password must be at least 6 characters');
    }

    const [existing] = await pool.query(
      'SELECT id, email FROM users WHERE id = ?',
      [userId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'User not found');
    }

    const passwordHash = await bcrypt.hash(newPassword, 10);

    await pool.query(
      'UPDATE users SET password_hash = ? WHERE id = ?',
      [passwordHash, userId]
    );

    logger.info(`Password reset for User ID ${userId} (${existing[0].email}) by Admin ID: ${req.user?.id}`);

    return responseHelper.success(res, null, 'Password reset successfully');
  } catch (err) {
    logger.error(`resetUserPassword error: ${err.message}`);
    next(err);
  }
}

module.exports = {
  getUsers,
  createUser,
  updateUser,
  deleteUser,
  resetUserPassword,
};

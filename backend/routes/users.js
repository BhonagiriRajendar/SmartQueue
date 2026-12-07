const router = require('express').Router();
const bcrypt = require('bcrypt');
const pool = require('../config/db');
const { authenticate } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  success,
  created,
  notFound,
  badRequest,
  paginated,
} = require('../utils/responseHelper');
const logger = require('../utils/logger');

// All user management routes require admin role
router.use(authenticate, authorize('admin'));

/**
 * GET /api/users
 * List staff users with search, role filter, and pagination
 */
router.get('/', async (req, res, next) => {
  const page = Math.max(1, parseInt(req.query.page || '1', 10));
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit || '20', 10)));
  const offset = (page - 1) * limit;
  const { role, search } = req.query;

  try {
    let whereClauses = [];
    let params = [];

    if (role && ['admin', 'receptionist', 'doctor'].includes(role)) {
      whereClauses.push('u.role = ?');
      params.push(role);
    }

    if (search) {
      whereClauses.push('(u.name LIKE ? OR u.email LIKE ?)');
      params.push(`%${search}%`, `%${search}%`);
    }

    const whereStr = whereClauses.length ? `WHERE ${whereClauses.join(' AND ')}` : '';

    // Count query
    const [countRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM users u ${whereStr}`,
      params
    );
    const total = parseInt(countRows[0].total, 10);
    const totalPages = Math.ceil(total / limit);

    // Data query
    const [rows] = await pool.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         u.is_active,
         u.last_login_at,
         u.created_at,
         d.id AS doctor_id,
         d.specialization,
         d.is_available,
         d.queue_paused
       FROM users u
       LEFT JOIN doctors d ON d.user_id = u.id
       ${whereStr}
       ORDER BY u.created_at DESC
       LIMIT ? OFFSET ?`,
      [...params, limit, offset]
    );

    const users = rows.map((r) => ({
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      isActive: Boolean(r.is_active),
      lastLoginAt: r.last_login_at,
      createdAt: r.created_at,
      doctorDetails: r.doctor_id
        ? {
            id: r.doctor_id,
            specialization: r.specialization,
            isAvailable: Boolean(r.is_available),
            queuePaused: Boolean(r.queue_paused),
          }
        : null,
    }));

    return paginated(res, users, { page, limit, total, totalPages }, 'Staff users retrieved');
  } catch (err) {
    logger.error(`Error listing users: ${err.message}`);
    return next(err);
  }
});

/**
 * GET /api/users/:id
 * Get single staff user
 */
router.get('/:id', async (req, res, next) => {
  const userId = parseInt(req.params.id, 10);

  if (isNaN(userId)) {
    return badRequest(res, 'Valid user ID is required');
  }

  try {
    const [rows] = await pool.query(
      `SELECT
         u.id,
         u.name,
         u.email,
         u.role,
         u.is_active,
         u.last_login_at,
         u.created_at,
         d.id AS doctor_id,
         d.specialization,
         d.is_available,
         d.queue_paused
       FROM users u
       LEFT JOIN doctors d ON d.user_id = u.id
       WHERE u.id = ?`,
      [userId]
    );

    if (!rows.length) {
      return notFound(res, 'User not found');
    }

    const r = rows[0];
    const user = {
      id: r.id,
      name: r.name,
      email: r.email,
      role: r.role,
      isActive: Boolean(r.is_active),
      lastLoginAt: r.last_login_at,
      createdAt: r.created_at,
      doctorDetails: r.doctor_id
        ? {
            id: r.doctor_id,
            specialization: r.specialization,
            isAvailable: Boolean(r.is_available),
            queuePaused: Boolean(r.queue_paused),
          }
        : null,
    };

    return success(res, user, 'User details retrieved');
  } catch (err) {
    logger.error(`Error retrieving user: ${err.message}`);
    return next(err);
  }
});

/**
 * POST /api/users
 * Create a new staff user (admin, receptionist, or doctor)
 */
router.post('/', async (req, res, next) => {
  const { name, email, password, role, specialization, department_id } = req.body;

  if (!name || !email || !password || !role) {
    return badRequest(res, 'Name, email, password, and role are required');
  }

  if (!['admin', 'receptionist', 'doctor'].includes(role)) {
    return badRequest(res, "Role must be one of: 'admin', 'receptionist', 'doctor'");
  }

  if (password.length < 6) {
    return badRequest(res, 'Password must be at least 6 characters long');
  }

  const conn = await pool.getConnection();

  try {
    // Check email uniqueness
    const [existing] = await conn.query(`SELECT id FROM users WHERE email = ?`, [email.toLowerCase().trim()]);
    if (existing.length > 0) {
      conn.release();
      return badRequest(res, 'A user with this email already exists');
    }

    await conn.beginTransaction();

    const passwordHash = await bcrypt.hash(password, 10);

    const [userResult] = await conn.query(
      `INSERT INTO users (name, email, password_hash, role) VALUES (?, ?, ?, ?)`,
      [name.trim(), email.toLowerCase().trim(), passwordHash, role]
    );

    const userId = userResult.insertId;
    let doctorId = null;

    if (role === 'doctor') {
      const spec = specialization || 'General Medicine';
      const [docResult] = await conn.query(
        `INSERT INTO doctors (user_id, specialization) VALUES (?, ?)`,
        [userId, spec]
      );
      doctorId = docResult.insertId;

      // Link primary department if provided
      if (department_id) {
        await conn.query(
          `INSERT INTO doctor_departments (doctor_id, department_id, is_primary) VALUES (?, ?, TRUE)`,
          [doctorId, department_id]
        );
      }

      // Initialize default queue settings for doctor
      await conn.query(
        `INSERT INTO queue_settings (doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes)
         VALUES (?, 10, TRUE, 50, 5)`,
        [doctorId]
      );
    }

    await conn.commit();

    return created(
      res,
      {
        id: userId,
        name: name.trim(),
        email: email.toLowerCase().trim(),
        role,
        doctorId,
      },
      'User created successfully'
    );
  } catch (err) {
    await conn.rollback();
    logger.error(`Error creating user: ${err.message}`);
    return next(err);
  } finally {
    conn.release();
  }
});

/**
 * PUT /api/users/:id
 * Update staff user
 */
router.put('/:id', async (req, res, next) => {
  const userId = parseInt(req.params.id, 10);
  const { name, email, role, is_active, password, specialization } = req.body;

  if (isNaN(userId)) {
    return badRequest(res, 'Valid user ID is required');
  }

  try {
    const [existing] = await pool.query(`SELECT id, role FROM users WHERE id = ?`, [userId]);
    if (!existing.length) {
      return notFound(res, 'User not found');
    }

    const updates = [];
    const values = [];

    if (name) {
      updates.push('name = ?');
      values.push(name.trim());
    }

    if (email) {
      // Check duplicate email
      const [emailCheck] = await pool.query(
        `SELECT id FROM users WHERE email = ? AND id != ?`,
        [email.toLowerCase().trim(), userId]
      );
      if (emailCheck.length > 0) {
        return badRequest(res, 'Email is already used by another user');
      }
      updates.push('email = ?');
      values.push(email.toLowerCase().trim());
    }

    if (role && ['admin', 'receptionist', 'doctor'].includes(role)) {
      updates.push('role = ?');
      values.push(role);
    }

    if (is_active !== undefined) {
      // Prevent admin from deactivating their own account
      if (req.user.id === userId && !is_active) {
        return badRequest(res, 'You cannot deactivate your own admin account');
      }
      updates.push('is_active = ?');
      values.push(Boolean(is_active));
    }

    if (password) {
      if (password.length < 6) {
        return badRequest(res, 'Password must be at least 6 characters');
      }
      const hash = await bcrypt.hash(password, 10);
      updates.push('password_hash = ?');
      values.push(hash);
    }

    if (updates.length > 0) {
      values.push(userId);
      await pool.query(`UPDATE users SET ${updates.join(', ')} WHERE id = ?`, values);
    }

    // Update doctor specialization if applicable
    if (specialization) {
      await pool.query(
        `UPDATE doctors SET specialization = ? WHERE user_id = ?`,
        [specialization, userId]
      );
    }

    // Retrieve updated record
    const [updatedRows] = await pool.query(
      `SELECT u.id, u.name, u.email, u.role, u.is_active, u.last_login_at, d.specialization
       FROM users u
       LEFT JOIN doctors d ON d.user_id = u.id
       WHERE u.id = ?`,
      [userId]
    );

    return success(res, updatedRows[0], 'User updated successfully');
  } catch (err) {
    logger.error(`Error updating user: ${err.message}`);
    return next(err);
  }
});

/**
 * DELETE /api/users/:id
 * Delete or deactivate staff user
 */
router.delete('/:id', async (req, res, next) => {
  const userId = parseInt(req.params.id, 10);

  if (isNaN(userId)) {
    return badRequest(res, 'Valid user ID is required');
  }

  // Prevent self-deletion
  if (req.user.id === userId) {
    return badRequest(res, 'You cannot delete your own admin account');
  }

  try {
    const [existing] = await pool.query(`SELECT id, name, role FROM users WHERE id = ?`, [userId]);
    if (!existing.length) {
      return notFound(res, 'User not found');
    }

    // Soft-deactivate to preserve audit trail and historical queue records
    await pool.query(`UPDATE users SET is_active = FALSE WHERE id = ?`, [userId]);

    return success(res, { id: userId }, `User '${existing[0].name}' has been deactivated`);
  } catch (err) {
    logger.error(`Error deleting user: ${err.message}`);
    return next(err);
  }
});

module.exports = router;

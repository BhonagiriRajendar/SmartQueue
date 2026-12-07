const router = require('express').Router();
const pool = require('../config/db');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  success,
  created,
  notFound,
  badRequest,
  forbidden,
} = require('../utils/responseHelper');
const { getDoctorQueue } = require('../services/queueService');
const { getIO } = require('../config/socket');
const { broadcastQueueUpdate, emitQueuePaused } = require('../sockets/queueSocket');
const logger = require('../utils/logger');

/**
 * GET /api/doctors
 * Public / Staff: List all doctors with their department and status
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const [rows] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name AS doctor_name,
         u.email,
         d.specialization,
         d.is_available,
         d.queue_paused,
         dept.id AS department_id,
         dept.name AS department_name,
         COUNT(CASE WHEN qt.token_date = CURDATE() AND qt.status IN ('WAITING', 'APPROACHING') THEN 1 END) AS waiting_count,
         COUNT(CASE WHEN qt.token_date = CURDATE() AND qt.status = 'IN_CONSULTATION' THEN 1 END) AS in_consultation_count,
         COUNT(CASE WHEN qt.token_date = CURDATE() AND qt.status = 'COMPLETED' THEN 1 END) AS completed_count
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id AND dd.is_primary = TRUE
       LEFT JOIN departments dept ON dept.id = dd.department_id
       LEFT JOIN queue_tokens qt ON qt.doctor_id = d.id
       WHERE u.is_active = TRUE
       GROUP BY d.id, d.user_id, u.name, u.email, d.specialization, d.is_available, d.queue_paused, dept.id, dept.name
       ORDER BY u.name ASC`
    );

    const doctors = rows.map((r) => ({
      id: r.id,
      userId: r.user_id,
      name: r.doctor_name,
      email: r.email,
      specialization: r.specialization,
      isAvailable: Boolean(r.is_available),
      queuePaused: Boolean(r.queue_paused),
      department: r.department_id
        ? {
            id: r.department_id,
            name: r.department_name,
          }
        : null,
      stats: {
        waiting: parseInt(r.waiting_count || 0, 10),
        inConsultation: parseInt(r.in_consultation_count || 0, 10),
        completed: parseInt(r.completed_count || 0, 10),
      },
    }));

    return success(res, doctors, 'Doctors retrieved successfully');
  } catch (err) {
    logger.error(`Error retrieving doctors: ${err.message}`);
    return next(err);
  }
});

/**
 * GET /api/doctors/:id
 * Get single doctor profile
 */
router.get('/:id', optionalAuth, async (req, res, next) => {
  const doctorId = parseInt(req.params.id, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctor ID is required');
  }

  try {
    const [rows] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name AS doctor_name,
         u.email,
         d.specialization,
         d.is_available,
         d.queue_paused,
         d.created_at,
         qs.fallback_duration_minutes,
         qs.max_tokens_per_day,
         qs.recall_wait_minutes
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN queue_settings qs ON qs.doctor_id = d.id
       WHERE d.id = ?`,
      [doctorId]
    );

    if (!rows.length) {
      return notFound(res, 'Doctor not found');
    }

    const r = rows[0];

    // Fetch assigned departments
    const [deptRows] = await pool.query(
      `SELECT dept.id, dept.name, dd.is_primary
       FROM doctor_departments dd
       JOIN departments dept ON dept.id = dd.department_id
       WHERE dd.doctor_id = ?
       ORDER BY dd.is_primary DESC`,
      [doctorId]
    );

    const doctor = {
      id: r.id,
      userId: r.user_id,
      name: r.doctor_name,
      email: r.email,
      specialization: r.specialization,
      isAvailable: Boolean(r.is_available),
      queuePaused: Boolean(r.queue_paused),
      createdAt: r.created_at,
      departments: deptRows.map((d) => ({
        id: d.id,
        name: d.name,
        isPrimary: Boolean(d.is_primary),
      })),
      settings: {
        fallbackDurationMinutes: r.fallback_duration_minutes || 10,
        maxTokensPerDay: r.max_tokens_per_day || 50,
        recallWaitMinutes: r.recall_wait_minutes || 5,
      },
    };

    return success(res, doctor, 'Doctor profile retrieved');
  } catch (err) {
    logger.error(`Error retrieving doctor profile: ${err.message}`);
    return next(err);
  }
});

/**
 * GET /api/doctors/:id/queue
 * Staff endpoint: Get doctor's full active queue with patient info
 */
router.get('/:id/queue', authenticate, authorize('admin', 'receptionist', 'doctor'), async (req, res, next) => {
  const doctorId = parseInt(req.params.id, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctor ID is required');
  }

  try {
    // If user is doctor, ensure they can view their own queue
    if (req.user.role === 'doctor') {
      const [doctorRows] = await pool.query(`SELECT id FROM doctors WHERE user_id = ?`, [req.user.id]);
      if (!doctorRows.length || doctorRows[0].id !== doctorId) {
        return forbidden(res, 'You can only view your own queue');
      }
    }

    // Include patient details for staff view
    const queue = await getDoctorQueue(doctorId, true);

    return success(res, queue, 'Doctor queue retrieved successfully');
  } catch (err) {
    logger.error(`Error retrieving doctor queue: ${err.message}`);
    return next(err);
  }
});

/**
 * POST /api/doctors
 * Admin only: Create a doctor profile linked to a staff user
 * Body: { user_id, specialization, department_id? }
 */
router.post('/', authenticate, authorize('admin'), async (req, res, next) => {
  const { user_id, specialization, department_id } = req.body;

  if (!user_id || !specialization) {
    return badRequest(res, 'user_id and specialization are required');
  }

  const conn = await pool.getConnection();

  try {
    // Verify user exists and has role 'doctor'
    const [userRows] = await conn.query(`SELECT id, role, is_active FROM users WHERE id = ?`, [user_id]);
    if (!userRows.length) {
      conn.release();
      return notFound(res, 'User not found');
    }

    if (userRows[0].role !== 'doctor') {
      conn.release();
      return badRequest(res, "Selected user must have role 'doctor'");
    }

    // Check if doctor profile already exists for this user
    const [existing] = await conn.query(`SELECT id FROM doctors WHERE user_id = ?`, [user_id]);
    if (existing.length > 0) {
      conn.release();
      return badRequest(res, 'A doctor profile already exists for this user');
    }

    await conn.beginTransaction();

    const [docResult] = await conn.query(
      `INSERT INTO doctors (user_id, specialization) VALUES (?, ?)`,
      [user_id, specialization.trim()]
    );
    const doctorId = docResult.insertId;

    if (department_id) {
      await conn.query(
        `INSERT INTO doctor_departments (doctor_id, department_id, is_primary) VALUES (?, ?, TRUE)`,
        [doctorId, department_id]
      );
    }

    // Initialize default queue settings
    await conn.query(
      `INSERT INTO queue_settings (doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes)
       VALUES (?, 10, TRUE, 50, 5)`,
      [doctorId]
    );

    await conn.commit();

    return created(
      res,
      {
        id: doctorId,
        userId: user_id,
        specialization: specialization.trim(),
        departmentId: department_id || null,
      },
      'Doctor profile created successfully'
    );
  } catch (err) {
    await conn.rollback();
    logger.error(`Error creating doctor: ${err.message}`);
    return next(err);
  } finally {
    conn.release();
  }
});

/**
 * PUT /api/doctors/:id
 * Admin or doctor self: Update doctor specialization, availability, or department
 */
router.put('/:id', authenticate, authorize('admin', 'doctor'), async (req, res, next) => {
  const doctorId = parseInt(req.params.id, 10);
  const { specialization, is_available, queue_paused, department_id } = req.body;

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctor ID is required');
  }

  try {
    const [doctorRows] = await pool.query(`SELECT id, user_id FROM doctors WHERE id = ?`, [doctorId]);
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];

    // Doctor can only update their own record
    if (req.user.role === 'doctor' && doctor.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to update this doctor profile');
    }

    const updates = [];
    const values = [];

    if (specialization) {
      updates.push('specialization = ?');
      values.push(specialization.trim());
    }

    if (is_available !== undefined) {
      updates.push('is_available = ?');
      values.push(Boolean(is_available));
    }

    if (queue_paused !== undefined) {
      updates.push('queue_paused = ?');
      values.push(Boolean(queue_paused));
    }

    if (updates.length > 0) {
      values.push(doctorId);
      await pool.query(`UPDATE doctors SET ${updates.join(', ')} WHERE id = ?`, values);
    }

    // Update primary department if requested (admin only)
    if (department_id && req.user.role === 'admin') {
      await pool.query(
        `INSERT INTO doctor_departments (doctor_id, department_id, is_primary)
         VALUES (?, ?, TRUE)
         ON DUPLICATE KEY UPDATE is_primary = TRUE`,
        [doctorId, department_id]
      );
    }

    // Broadcast Socket update if availability or pause status changed
    try {
      const io = getIO();
      if (queue_paused !== undefined) {
        emitQueuePaused(io, doctorId, Boolean(queue_paused));
      }
      await broadcastQueueUpdate(io, doctorId);
    } catch (socketErr) {
      logger.warn(`Socket broadcast failed on doctor update: ${socketErr.message}`);
    }

    const [updated] = await pool.query(
      `SELECT d.id, d.user_id, u.name, d.specialization, d.is_available, d.queue_paused
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );

    return success(res, updated[0], 'Doctor updated successfully');
  } catch (err) {
    logger.error(`Error updating doctor: ${err.message}`);
    return next(err);
  }
});

/**
 * DELETE /api/doctors/:id
 * Admin only: Remove doctor profile
 */
router.delete('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  const doctorId = parseInt(req.params.id, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctor ID is required');
  }

  try {
    const [existing] = await pool.query(`SELECT id, user_id FROM doctors WHERE id = ?`, [doctorId]);
    if (!existing.length) {
      return notFound(res, 'Doctor not found');
    }

    // Set unavailable rather than hard deleting to maintain referential integrity with tokens
    await pool.query(`UPDATE doctors SET is_available = FALSE WHERE id = ?`, [doctorId]);

    return success(res, { id: doctorId }, 'Doctor marked as unavailable');
  } catch (err) {
    logger.error(`Error deleting doctor: ${err.message}`);
    return next(err);
  }
});

module.exports = router;

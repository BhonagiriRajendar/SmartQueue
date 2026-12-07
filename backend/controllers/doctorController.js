const pool = require('../config/db');
const responseHelper = require('../utils/responseHelper');
const logger = require('../utils/logger');
const queueService = require('../services/queueService');

/**
 * List doctors with their user info and primary department.
 * Supports filtering by ?department_id= and ?available=.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getDoctors(req, res, next) {
  try {
    const { department_id, available } = req.query;

    let whereClause = 'WHERE u.is_active = TRUE';
    const params = [];

    if (department_id) {
      const deptId = parseInt(department_id, 10);
      if (!isNaN(deptId)) {
        whereClause += ` AND EXISTS (
          SELECT 1 FROM doctor_departments dd_sub
          WHERE dd_sub.doctor_id = d.id AND dd_sub.department_id = ?
        )`;
        params.push(deptId);
      }
    }

    if (available !== undefined) {
      whereClause += ' AND d.is_available = ?';
      params.push(available === 'true' || available === '1' ? 1 : 0);
    }

    const [doctors] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name,
         u.email,
         u.is_active,
         d.specialization,
         d.is_available,
         d.queue_paused,
         d.created_at,
         primary_dept.id AS primary_department_id,
         primary_dept.name AS primary_department_name
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN doctor_departments dd_primary ON dd_primary.doctor_id = d.id AND dd_primary.is_primary = TRUE
       LEFT JOIN departments primary_dept ON primary_dept.id = dd_primary.department_id
       ${whereClause}
       ORDER BY u.name ASC`,
      params
    );

    if (doctors.length === 0) {
      return responseHelper.success(res, [], 'Doctors retrieved successfully');
    }

    // Fetch all department mappings for these doctors
    const doctorIds = doctors.map((doc) => doc.id);
    const [allDepts] = await pool.query(
      `SELECT
         dd.doctor_id,
         dept.id AS department_id,
         dept.name AS department_name,
         dd.is_primary
       FROM doctor_departments dd
       JOIN departments dept ON dept.id = dd.department_id
       WHERE dd.doctor_id IN (?)
       ORDER BY dd.is_primary DESC, dept.name ASC`,
      [doctorIds]
    );

    const deptsByDoctor = {};
    for (const row of allDepts) {
      if (!deptsByDoctor[row.doctor_id]) {
        deptsByDoctor[row.doctor_id] = [];
      }
      deptsByDoctor[row.doctor_id].push({
        id: row.department_id,
        name: row.department_name,
        is_primary: Boolean(row.is_primary),
      });
    }

    const formatted = doctors.map((doc) => ({
      ...doc,
      is_available: Boolean(doc.is_available),
      queue_paused: Boolean(doc.queue_paused),
      is_active: Boolean(doc.is_active),
      departments: deptsByDoctor[doc.id] || [],
    }));

    return responseHelper.success(res, formatted, 'Doctors retrieved successfully');
  } catch (err) {
    logger.error(`getDoctors error: ${err.message}`);
    next(err);
  }
}

/**
 * Get a single doctor by ID with assigned departments and queue settings.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getDoctor(req, res, next) {
  try {
    const { id } = req.params;
    const doctorId = parseInt(id, 10);

    if (isNaN(doctorId)) {
      return responseHelper.badRequest(res, 'Invalid doctor ID');
    }

    const [doctors] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name,
         u.email,
         u.is_active,
         d.specialization,
         d.is_available,
         d.queue_paused,
         d.created_at,
         d.updated_at
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );

    if (doctors.length === 0) {
      return responseHelper.notFound(res, 'Doctor not found');
    }

    const doctor = doctors[0];

    // Fetch assigned departments
    const [departments] = await pool.query(
      `SELECT
         dept.id,
         dept.name,
         dept.description,
         dd.is_primary
       FROM doctor_departments dd
       JOIN departments dept ON dept.id = dd.department_id
       WHERE dd.doctor_id = ?
       ORDER BY dd.is_primary DESC, dept.name ASC`,
      [doctorId]
    );

    // Fetch queue settings
    const [queueSettings] = await pool.query(
      `SELECT
         id,
         fallback_duration_minutes,
         daily_reset,
         max_tokens_per_day,
         recall_wait_minutes,
         created_at,
         updated_at
       FROM queue_settings
       WHERE doctor_id = ?`,
      [doctorId]
    );

    return responseHelper.success(
      res,
      {
        ...doctor,
        is_available: Boolean(doctor.is_available),
        queue_paused: Boolean(doctor.queue_paused),
        is_active: Boolean(doctor.is_active),
        departments: departments.map((d) => ({
          ...d,
          is_primary: Boolean(d.is_primary),
        })),
        queue_settings: queueSettings[0]
          ? {
              ...queueSettings[0],
              daily_reset: Boolean(queueSettings[0].daily_reset),
            }
          : null,
      },
      'Doctor details retrieved successfully'
    );
  } catch (err) {
    logger.error(`getDoctor error: ${err.message}`);
    next(err);
  }
}

/**
 * Create a doctor profile for an existing staff user with role='doctor'.
 * Creates the doctor record, department associations, and default queue_settings in a single transaction.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function createDoctor(req, res, next) {
  const connection = await pool.getConnection();
  try {
    const { user_id, specialization, department_ids, primary_department_id } = req.body;

    const userId = parseInt(user_id, 10);
    if (isNaN(userId)) {
      return responseHelper.badRequest(res, 'Valid user ID is required');
    }

    if (!specialization || !specialization.trim()) {
      return responseHelper.badRequest(res, 'Specialization is required');
    }

    if (!Array.isArray(department_ids) || department_ids.length === 0) {
      return responseHelper.badRequest(res, 'At least one department ID is required');
    }

    // Verify user exists and has doctor role
    const [userRows] = await pool.query(
      'SELECT id, name, email, role, is_active FROM users WHERE id = ?',
      [userId]
    );

    if (userRows.length === 0) {
      return responseHelper.notFound(res, 'User not found');
    }

    const targetUser = userRows[0];
    if (targetUser.role !== 'doctor') {
      return responseHelper.badRequest(res, 'Selected user must have role "doctor"');
    }

    // Check if doctor profile already exists for this user
    const [existingDoc] = await pool.query(
      'SELECT id FROM doctors WHERE user_id = ?',
      [userId]
    );

    if (existingDoc.length > 0) {
      return responseHelper.badRequest(res, 'Doctor profile already exists for this user');
    }

    // Verify departments exist
    const numericDeptIds = department_ids.map((id) => parseInt(id, 10)).filter((id) => !isNaN(id));
    if (numericDeptIds.length !== department_ids.length) {
      return responseHelper.badRequest(res, 'Invalid department IDs provided');
    }

    const [validDepts] = await pool.query(
      'SELECT id FROM departments WHERE id IN (?) AND is_active = TRUE',
      [numericDeptIds]
    );

    if (validDepts.length !== numericDeptIds.length) {
      return responseHelper.badRequest(res, 'One or more departments do not exist or are inactive');
    }

    const primaryDeptId = primary_department_id
      ? parseInt(primary_department_id, 10)
      : numericDeptIds[0];

    // Begin Transaction
    await connection.beginTransaction();

    // 1. Insert doctor record
    const [docResult] = await connection.query(
      `INSERT INTO doctors (user_id, specialization, is_available, queue_paused)
       VALUES (?, ?, TRUE, FALSE)`,
      [userId, specialization.trim()]
    );
    const doctorId = docResult.insertId;

    // 2. Insert department associations
    for (const deptId of numericDeptIds) {
      const isPrimary = deptId === primaryDeptId;
      await connection.query(
        `INSERT INTO doctor_departments (doctor_id, department_id, is_primary)
         VALUES (?, ?, ?)`,
        [doctorId, deptId, isPrimary]
      );
    }

    // 3. Insert default queue settings
    await connection.query(
      `INSERT INTO queue_settings (doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes)
       VALUES (?, 10, TRUE, 50, 5)`,
      [doctorId]
    );

    await connection.commit();

    logger.info(`Doctor profile created: ID ${doctorId} (User ID: ${userId}, Specialization: ${specialization.trim()})`);

    // Fetch created doctor
    const [createdDoc] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name,
         u.email,
         d.specialization,
         d.is_available,
         d.queue_paused,
         d.created_at
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );

    const [assignedDepts] = await pool.query(
      `SELECT dept.id, dept.name, dd.is_primary
       FROM doctor_departments dd
       JOIN departments dept ON dept.id = dd.department_id
       WHERE dd.doctor_id = ?`,
      [doctorId]
    );

    return responseHelper.created(
      res,
      {
        ...createdDoc[0],
        is_available: Boolean(createdDoc[0].is_available),
        queue_paused: Boolean(createdDoc[0].queue_paused),
        departments: assignedDepts.map((d) => ({
          ...d,
          is_primary: Boolean(d.is_primary),
        })),
      },
      'Doctor profile created successfully'
    );
  } catch (err) {
    await connection.rollback();
    logger.error(`createDoctor error: ${err.message}`);
    next(err);
  } finally {
    connection.release();
  }
}

/**
 * Update doctor profile.
 * Supports updating specialization, is_available, queue_paused, and department assignments.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function updateDoctor(req, res, next) {
  const connection = await pool.getConnection();
  try {
    const { id } = req.params;
    const doctorId = parseInt(id, 10);

    if (isNaN(doctorId)) {
      return responseHelper.badRequest(res, 'Invalid doctor ID');
    }

    const [existing] = await pool.query(
      'SELECT id, user_id FROM doctors WHERE id = ?',
      [doctorId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'Doctor not found');
    }

    const { specialization, is_available, queue_paused, department_ids, primary_department_id } = req.body;

    await connection.beginTransaction();

    const updates = [];
    const values = [];

    if (specialization !== undefined) {
      if (!specialization.trim()) {
        await connection.rollback();
        return responseHelper.badRequest(res, 'Specialization cannot be empty');
      }
      updates.push('specialization = ?');
      values.push(specialization.trim());
    }

    if (is_available !== undefined) {
      updates.push('is_available = ?');
      values.push(Boolean(is_available) ? 1 : 0);
    }

    if (queue_paused !== undefined) {
      updates.push('queue_paused = ?');
      values.push(Boolean(queue_paused) ? 1 : 0);
    }

    if (updates.length > 0) {
      values.push(doctorId);
      await connection.query(
        `UPDATE doctors SET ${updates.join(', ')} WHERE id = ?`,
        values
      );
    }

    // Update department assignments if department_ids is provided
    if (department_ids !== undefined) {
      if (!Array.isArray(department_ids) || department_ids.length === 0) {
        await connection.rollback();
        return responseHelper.badRequest(res, 'At least one department ID is required');
      }

      const numericDeptIds = department_ids.map((d) => parseInt(d, 10)).filter((d) => !isNaN(d));
      if (numericDeptIds.length !== department_ids.length) {
        await connection.rollback();
        return responseHelper.badRequest(res, 'Invalid department IDs provided');
      }

      const [validDepts] = await connection.query(
        'SELECT id FROM departments WHERE id IN (?) AND is_active = TRUE',
        [numericDeptIds]
      );

      if (validDepts.length !== numericDeptIds.length) {
        await connection.rollback();
        return responseHelper.badRequest(res, 'One or more departments do not exist or are inactive');
      }

      // Remove existing department mappings
      await connection.query('DELETE FROM doctor_departments WHERE doctor_id = ?', [doctorId]);

      const primaryDeptId = primary_department_id
        ? parseInt(primary_department_id, 10)
        : numericDeptIds[0];

      for (const deptId of numericDeptIds) {
        const isPrimary = deptId === primaryDeptId;
        await connection.query(
          `INSERT INTO doctor_departments (doctor_id, department_id, is_primary)
           VALUES (?, ?, ?)`,
          [doctorId, deptId, isPrimary]
        );
      }
    }

    await connection.commit();

    logger.info(`Doctor ID ${doctorId} updated by User ID: ${req.user?.id}`);

    // Return updated doctor
    const [updatedDoctor] = await pool.query(
      `SELECT
         d.id,
         d.user_id,
         u.name,
         u.email,
         d.specialization,
         d.is_available,
         d.queue_paused,
         d.updated_at
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );

    const [updatedDepts] = await pool.query(
      `SELECT dept.id, dept.name, dd.is_primary
       FROM doctor_departments dd
       JOIN departments dept ON dept.id = dd.department_id
       WHERE dd.doctor_id = ?
       ORDER BY dd.is_primary DESC, dept.name ASC`,
      [doctorId]
    );

    return responseHelper.success(
      res,
      {
        ...updatedDoctor[0],
        is_available: Boolean(updatedDoctor[0].is_available),
        queue_paused: Boolean(updatedDoctor[0].queue_paused),
        departments: updatedDepts.map((d) => ({
          ...d,
          is_primary: Boolean(d.is_primary),
        })),
      },
      'Doctor updated successfully'
    );
  } catch (err) {
    await connection.rollback();
    logger.error(`updateDoctor error: ${err.message}`);
    next(err);
  } finally {
    connection.release();
  }
}

/**
 * Delete a doctor profile.
 * Only allowed if no active queue tokens exist for this doctor today.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function deleteDoctor(req, res, next) {
  try {
    const { id } = req.params;
    const doctorId = parseInt(id, 10);

    if (isNaN(doctorId)) {
      return responseHelper.badRequest(res, 'Invalid doctor ID');
    }

    const [existing] = await pool.query(
      'SELECT id FROM doctors WHERE id = ?',
      [doctorId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'Doctor not found');
    }

    // Check if there are active queue tokens today
    const [activeTokens] = await pool.query(
      `SELECT COUNT(*) AS active_count
       FROM queue_tokens
       WHERE doctor_id = ?
         AND token_date = CURDATE()
         AND status IN ('WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION')`,
      [doctorId]
    );

    if (activeTokens[0].active_count > 0) {
      return responseHelper.badRequest(
        res,
        'Cannot delete doctor with active queue tokens today'
      );
    }

    // Delete doctor (cascades to doctor_departments and queue_settings)
    await pool.query('DELETE FROM doctors WHERE id = ?', [doctorId]);

    logger.info(`Doctor ID ${doctorId} deleted by Admin ID: ${req.user?.id}`);

    return responseHelper.success(res, null, 'Doctor profile deleted successfully');
  } catch (err) {
    logger.error(`deleteDoctor error: ${err.message}`);
    next(err);
  }
}

/**
 * Get active queue for a doctor (staff view with patient names).
 * Uses getDoctorQueue from queueService with includePatientInfo=true.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getDoctorQueue(req, res, next) {
  try {
    const doctorId = parseInt(req.params.id || req.params.doctorId, 10);

    if (isNaN(doctorId)) {
      return responseHelper.badRequest(res, 'Invalid doctor ID');
    }

    const [doctorRows] = await pool.query(
      'SELECT id FROM doctors WHERE id = ?',
      [doctorId]
    );

    if (doctorRows.length === 0) {
      return responseHelper.notFound(res, 'Doctor not found');
    }

    const queue = await queueService.getDoctorQueue(doctorId, true);

    return responseHelper.success(
      res,
      queue,
      'Doctor queue retrieved successfully'
    );
  } catch (err) {
    logger.error(`getDoctorQueue error: ${err.message}`);
    next(err);
  }
}

module.exports = {
  getDoctors,
  getDoctor,
  createDoctor,
  updateDoctor,
  deleteDoctor,
  getDoctorQueue,
};

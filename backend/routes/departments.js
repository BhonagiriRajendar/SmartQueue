const router = require('express').Router();
const pool = require('../config/db');
const { authenticate, optionalAuth } = require('../middleware/auth');
const { authorize } = require('../middleware/authorize');
const {
  success,
  created,
  notFound,
  badRequest,
} = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * GET /api/departments
 * Public: returns active departments (or all if staff) with doctor counts
 */
router.get('/', optionalAuth, async (req, res, next) => {
  try {
    const isStaff = Boolean(req.user);
    const whereStr = isStaff ? '' : 'WHERE dept.is_active = TRUE';

    const [rows] = await pool.query(
      `SELECT
         dept.id,
         dept.name,
         dept.description,
         dept.is_active,
         dept.created_at,
         COUNT(DISTINCT dd.doctor_id) AS doctor_count,
         COUNT(DISTINCT CASE WHEN d.is_available = TRUE THEN d.id END) AS available_doctors
       FROM departments dept
       LEFT JOIN doctor_departments dd ON dd.department_id = dept.id
       LEFT JOIN doctors d ON d.id = dd.doctor_id
       ${whereStr}
       GROUP BY dept.id, dept.name, dept.description, dept.is_active, dept.created_at
       ORDER BY dept.name ASC`
    );

    const departments = rows.map((r) => ({
      id: r.id,
      name: r.name,
      description: r.description,
      isActive: Boolean(r.is_active),
      createdAt: r.created_at,
      doctorCount: parseInt(r.doctor_count || 0, 10),
      availableDoctors: parseInt(r.available_doctors || 0, 10),
    }));

    return success(res, departments, 'Departments retrieved successfully');
  } catch (err) {
    logger.error(`Error retrieving departments: ${err.message}`);
    return next(err);
  }
});

/**
 * GET /api/departments/:id
 * Public: returns single department with assigned doctors
 */
router.get('/:id', optionalAuth, async (req, res, next) => {
  const deptId = parseInt(req.params.id, 10);

  if (isNaN(deptId)) {
    return badRequest(res, 'Valid department ID is required');
  }

  try {
    const [deptRows] = await pool.query(
      `SELECT id, name, description, is_active, created_at, updated_at
       FROM departments WHERE id = ?`,
      [deptId]
    );

    if (!deptRows.length) {
      return notFound(res, 'Department not found');
    }

    const department = deptRows[0];

    // Fetch assigned doctors
    const [doctors] = await pool.query(
      `SELECT
         d.id,
         u.name AS doctor_name,
         d.specialization,
         d.is_available,
         d.queue_paused,
         dd.is_primary
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       JOIN doctor_departments dd ON dd.doctor_id = d.id
       WHERE dd.department_id = ? AND u.is_active = TRUE
       ORDER BY dd.is_primary DESC, u.name ASC`,
      [deptId]
    );

    return success(
      res,
      {
        ...department,
        isActive: Boolean(department.is_active),
        doctors: doctors.map((doc) => ({
          id: doc.id,
          name: doc.doctor_name,
          specialization: doc.specialization,
          isAvailable: Boolean(doc.is_available),
          queuePaused: Boolean(doc.queue_paused),
          isPrimary: Boolean(doc.is_primary),
        })),
      },
      'Department details retrieved'
    );
  } catch (err) {
    logger.error(`Error retrieving department: ${err.message}`);
    return next(err);
  }
});

/**
 * POST /api/departments
 * Admin only: create a department
 * Body: { name, description?, is_active? }
 */
router.post('/', authenticate, authorize('admin'), async (req, res, next) => {
  const { name, description, is_active = true } = req.body;

  if (!name || !name.trim()) {
    return badRequest(res, 'Department name is required');
  }

  try {
    const trimmedName = name.trim();
    const [existing] = await pool.query(
      `SELECT id FROM departments WHERE LOWER(name) = ?`,
      [trimmedName.toLowerCase()]
    );

    if (existing.length > 0) {
      return badRequest(res, 'A department with this name already exists');
    }

    const [result] = await pool.query(
      `INSERT INTO departments (name, description, is_active) VALUES (?, ?, ?)`,
      [trimmedName, description ? description.trim() : null, Boolean(is_active)]
    );

    const [createdDept] = await pool.query(
      `SELECT * FROM departments WHERE id = ?`,
      [result.insertId]
    );

    return created(res, createdDept[0], 'Department created successfully');
  } catch (err) {
    logger.error(`Error creating department: ${err.message}`);
    return next(err);
  }
});

/**
 * PUT /api/departments/:id
 * Admin only: update a department
 */
router.put('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  const deptId = parseInt(req.params.id, 10);
  const { name, description, is_active } = req.body;

  if (isNaN(deptId)) {
    return badRequest(res, 'Valid department ID is required');
  }

  try {
    const [existing] = await pool.query(`SELECT id FROM departments WHERE id = ?`, [deptId]);
    if (!existing.length) {
      return notFound(res, 'Department not found');
    }

    const updates = [];
    const values = [];

    if (name) {
      const trimmed = name.trim();
      const [duplicate] = await pool.query(
        `SELECT id FROM departments WHERE LOWER(name) = ? AND id != ?`,
        [trimmed.toLowerCase(), deptId]
      );
      if (duplicate.length > 0) {
        return badRequest(res, 'Another department with this name already exists');
      }
      updates.push('name = ?');
      values.push(trimmed);
    }

    if (description !== undefined) {
      updates.push('description = ?');
      values.push(description ? description.trim() : null);
    }

    if (is_active !== undefined) {
      updates.push('is_active = ?');
      values.push(Boolean(is_active));
    }

    if (updates.length > 0) {
      values.push(deptId);
      await pool.query(`UPDATE departments SET ${updates.join(', ')} WHERE id = ?`, values);
    }

    const [updated] = await pool.query(`SELECT * FROM departments WHERE id = ?`, [deptId]);

    return success(res, updated[0], 'Department updated successfully');
  } catch (err) {
    logger.error(`Error updating department: ${err.message}`);
    return next(err);
  }
});

/**
 * DELETE /api/departments/:id
 * Admin only: soft delete / deactivate department
 */
router.delete('/:id', authenticate, authorize('admin'), async (req, res, next) => {
  const deptId = parseInt(req.params.id, 10);

  if (isNaN(deptId)) {
    return badRequest(res, 'Valid department ID is required');
  }

  try {
    const [existing] = await pool.query(`SELECT id, name FROM departments WHERE id = ?`, [deptId]);
    if (!existing.length) {
      return notFound(res, 'Department not found');
    }

    // Soft deactivate department
    await pool.query(`UPDATE departments SET is_active = FALSE WHERE id = ?`, [deptId]);

    return success(
      res,
      { id: deptId },
      `Department '${existing[0].name}' deactivated successfully`
    );
  } catch (err) {
    logger.error(`Error deleting department: ${err.message}`);
    return next(err);
  }
});

module.exports = router;

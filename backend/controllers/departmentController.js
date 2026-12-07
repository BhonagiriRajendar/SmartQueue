const pool = require('../config/db');
const responseHelper = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * List all departments.
 * By default, returns only active departments.
 * Pass ?all=true to return all departments (admin view).
 * Includes the count of assigned doctors.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function getDepartments(req, res, next) {
  try {
    const showAll = req.query.all === 'true';
    let whereClause = '';

    if (!showAll) {
      whereClause = 'WHERE d.is_active = TRUE';
    }

    const [departments] = await pool.query(
      `SELECT
         d.id,
         d.name,
         d.description,
         d.is_active,
         d.created_at,
         d.updated_at,
         COUNT(DISTINCT dd.doctor_id) AS doctor_count
       FROM departments d
       LEFT JOIN doctor_departments dd ON dd.department_id = d.id
       ${whereClause}
       GROUP BY d.id
       ORDER BY d.name ASC`
    );

    const formatted = departments.map((dept) => ({
      ...dept,
      is_active: Boolean(dept.is_active),
      doctor_count: parseInt(dept.doctor_count || 0, 10),
    }));

    return responseHelper.success(res, formatted, 'Departments retrieved successfully');
  } catch (err) {
    logger.error(`getDepartments error: ${err.message}`);
    next(err);
  }
}

/**
 * Create a new hospital department (admin only).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function createDepartment(req, res, next) {
  try {
    const { name, description } = req.body;

    if (!name || !name.trim()) {
      return responseHelper.badRequest(res, 'Department name is required');
    }

    const trimmedName = name.trim();

    // Check if name already exists
    const [existing] = await pool.query(
      'SELECT id FROM departments WHERE name = ?',
      [trimmedName]
    );

    if (existing.length > 0) {
      return responseHelper.badRequest(res, 'A department with this name already exists');
    }

    const [result] = await pool.query(
      `INSERT INTO departments (name, description, is_active)
       VALUES (?, ?, TRUE)`,
      [trimmedName, description ? description.trim() : null]
    );

    const [newDept] = await pool.query(
      `SELECT id, name, description, is_active, created_at
       FROM departments WHERE id = ?`,
      [result.insertId]
    );

    logger.info(`Department created: ${trimmedName} (ID: ${result.insertId}) by Admin ID: ${req.user?.id}`);

    return responseHelper.created(
      res,
      {
        ...newDept[0],
        is_active: Boolean(newDept[0].is_active),
      },
      'Department created successfully'
    );
  } catch (err) {
    logger.error(`createDepartment error: ${err.message}`);
    next(err);
  }
}

/**
 * Update department name, description, or active status (admin only).
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function updateDepartment(req, res, next) {
  try {
    const { id } = req.params;
    const deptId = parseInt(id, 10);

    if (isNaN(deptId)) {
      return responseHelper.badRequest(res, 'Invalid department ID');
    }

    const [existing] = await pool.query(
      'SELECT id, name, description, is_active FROM departments WHERE id = ?',
      [deptId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'Department not found');
    }

    const currentDept = existing[0];
    const { name, description, is_active } = req.body;

    const updates = [];
    const values = [];

    if (name !== undefined) {
      const trimmedName = name.trim();
      if (!trimmedName) {
        return responseHelper.badRequest(res, 'Department name cannot be empty');
      }

      if (trimmedName !== currentDept.name) {
        const [duplicate] = await pool.query(
          'SELECT id FROM departments WHERE name = ? AND id != ?',
          [trimmedName, deptId]
        );
        if (duplicate.length > 0) {
          return responseHelper.badRequest(res, 'A department with this name already exists');
        }
      }

      updates.push('name = ?');
      values.push(trimmedName);
    }

    if (description !== undefined) {
      updates.push('description = ?');
      values.push(description ? description.trim() : null);
    }

    if (is_active !== undefined) {
      updates.push('is_active = ?');
      values.push(Boolean(is_active) ? 1 : 0);
    }

    if (updates.length === 0) {
      return responseHelper.badRequest(res, 'No fields to update provided');
    }

    values.push(deptId);
    await pool.query(
      `UPDATE departments SET ${updates.join(', ')} WHERE id = ?`,
      values
    );

    const [updated] = await pool.query(
      'SELECT id, name, description, is_active, created_at, updated_at FROM departments WHERE id = ?',
      [deptId]
    );

    logger.info(`Department ID ${deptId} updated by Admin ID: ${req.user?.id}`);

    return responseHelper.success(
      res,
      {
        ...updated[0],
        is_active: Boolean(updated[0].is_active),
      },
      'Department updated successfully'
    );
  } catch (err) {
    logger.error(`updateDepartment error: ${err.message}`);
    next(err);
  }
}

/**
 * Delete a department.
 * Allowed only if no active doctors are assigned.
 * If historical queue tokens reference this department, it will be deactivated instead of hard deleted.
 *
 * @param {import('express').Request} req
 * @param {import('express').Response} res
 * @param {import('express').NextFunction} next
 */
async function deleteDepartment(req, res, next) {
  try {
    const { id } = req.params;
    const deptId = parseInt(id, 10);

    if (isNaN(deptId)) {
      return responseHelper.badRequest(res, 'Invalid department ID');
    }

    const [existing] = await pool.query(
      'SELECT id, name FROM departments WHERE id = ?',
      [deptId]
    );

    if (existing.length === 0) {
      return responseHelper.notFound(res, 'Department not found');
    }

    // Check if active doctors are assigned to this department
    const [activeDoctors] = await pool.query(
      `SELECT COUNT(*) AS active_doctor_count
       FROM doctor_departments dd
       JOIN doctors d ON d.id = dd.doctor_id
       JOIN users u ON u.id = d.user_id
       WHERE dd.department_id = ? AND u.is_active = TRUE`,
      [deptId]
    );

    if (activeDoctors[0].active_doctor_count > 0) {
      return responseHelper.badRequest(
        res,
        'Cannot delete department: active doctors are assigned to this department'
      );
    }

    // Check for historical queue tokens
    const [tokenRecords] = await pool.query(
      'SELECT COUNT(*) AS token_count FROM queue_tokens WHERE department_id = ?',
      [deptId]
    );

    if (tokenRecords[0].token_count > 0) {
      // Deactivate instead of hard deleting to preserve referential integrity
      await pool.query('DELETE FROM doctor_departments WHERE department_id = ?', [deptId]);
      await pool.query('UPDATE departments SET is_active = FALSE WHERE id = ?', [deptId]);

      logger.info(`Department ID ${deptId} deactivated due to existing historical tokens by Admin ID: ${req.user?.id}`);

      return responseHelper.success(
        res,
        null,
        'Department has historical queue records and was deactivated instead of deleted'
      );
    }

    // Remove any remaining doctor_department records and delete department
    await pool.query('DELETE FROM doctor_departments WHERE department_id = ?', [deptId]);
    await pool.query('DELETE FROM departments WHERE id = ?', [deptId]);

    logger.info(`Department ID ${deptId} permanently deleted by Admin ID: ${req.user?.id}`);

    return responseHelper.success(res, null, 'Department deleted successfully');
  } catch (err) {
    logger.error(`deleteDepartment error: ${err.message}`);
    next(err);
  }
}

module.exports = {
  getDepartments,
  createDepartment,
  updateDepartment,
  deleteDepartment,
};

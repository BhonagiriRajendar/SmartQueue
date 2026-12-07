const pool = require('../config/db');
const { success, notFound, badRequest } = require('../utils/responseHelper');
const logger = require('../utils/logger');

const DEFAULT_SETTINGS = {
  fallback_duration_minutes: 10,
  daily_reset: true,
  max_tokens_per_day: 50,
  recall_wait_minutes: 5,
};

/**
 * 1. getSettings
 * GET /api/settings/:doctorId
 * Admin only
 */
async function getSettings(req, res, next) {
  const doctorId = parseInt(req.params.doctorId, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctorId is required');
  }

  try {
    // Verify doctor exists
    const [doctorRows] = await pool.query(
      `SELECT d.id, u.name AS doctor_name
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );

    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];

    const [rows] = await pool.query(
      `SELECT
         id,
         doctor_id,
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

    if (!rows.length) {
      // Return defaults if not explicitly configured yet
      return success(
        res,
        {
          doctor_id: doctorId,
          doctor_name: doctor.doctor_name,
          ...DEFAULT_SETTINGS,
          is_default: true,
        },
        'Default queue settings retrieved'
      );
    }

    const settings = rows[0];
    return success(
      res,
      {
        ...settings,
        doctor_name: doctor.doctor_name,
        daily_reset: Boolean(settings.daily_reset),
        is_default: false,
      },
      'Queue settings retrieved successfully'
    );
  } catch (err) {
    logger.error(`getSettings error: ${err.message}`);
    return next(err);
  }
}

/**
 * 2. updateSettings
 * PUT /api/settings/:doctorId
 * Admin only
 * Body: { fallback_duration_minutes?, daily_reset?, max_tokens_per_day?, recall_wait_minutes? }
 */
async function updateSettings(req, res, next) {
  const doctorId = parseInt(req.params.doctorId, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctorId is required');
  }

  try {
    // Verify doctor exists
    const [doctorRows] = await pool.query(`SELECT id FROM doctors WHERE id = ?`, [doctorId]);
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }

    const {
      fallback_duration_minutes = DEFAULT_SETTINGS.fallback_duration_minutes,
      daily_reset = DEFAULT_SETTINGS.daily_reset,
      max_tokens_per_day = DEFAULT_SETTINGS.max_tokens_per_day,
      recall_wait_minutes = DEFAULT_SETTINGS.recall_wait_minutes,
    } = req.body;

    const fallbackNum = parseInt(fallback_duration_minutes, 10);
    const dailyResetBool = Boolean(daily_reset);
    const maxTokensNum = parseInt(max_tokens_per_day, 10);
    const recallWaitNum = parseInt(recall_wait_minutes, 10);

    if (isNaN(fallbackNum) || fallbackNum < 1 || fallbackNum > 120) {
      return badRequest(res, 'fallback_duration_minutes must be between 1 and 120');
    }
    if (isNaN(maxTokensNum) || maxTokensNum < 1 || maxTokensNum > 500) {
      return badRequest(res, 'max_tokens_per_day must be between 1 and 500');
    }
    if (isNaN(recallWaitNum) || recallWaitNum < 1 || recallWaitNum > 60) {
      return badRequest(res, 'recall_wait_minutes must be between 1 and 60');
    }

    // Upsert query
    await pool.query(
      `INSERT INTO queue_settings
         (doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes)
       VALUES (?, ?, ?, ?, ?)
       ON DUPLICATE KEY UPDATE
         fallback_duration_minutes = VALUES(fallback_duration_minutes),
         daily_reset = VALUES(daily_reset),
         max_tokens_per_day = VALUES(max_tokens_per_day),
         recall_wait_minutes = VALUES(recall_wait_minutes),
         updated_at = NOW()`,
      [doctorId, fallbackNum, dailyResetBool, maxTokensNum, recallWaitNum]
    );

    // Fetch updated row
    const [updatedRows] = await pool.query(
      `SELECT
         id,
         doctor_id,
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

    const updated = updatedRows[0];
    return success(
      res,
      {
        ...updated,
        daily_reset: Boolean(updated.daily_reset),
      },
      'Queue settings updated successfully'
    );
  } catch (err) {
    logger.error(`updateSettings error: ${err.message}`);
    return next(err);
  }
}

module.exports = {
  getSettings,
  updateSettings,
};

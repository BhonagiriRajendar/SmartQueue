const pool = require('../config/db');
const { success, badRequest } = require('../utils/responseHelper');
const logger = require('../utils/logger');

/**
 * 1. getSummary
 * GET /api/analytics/summary?date=YYYY-MM-DD&doctor_id=X
 * Admin endpoint
 */
async function getSummary(req, res, next) {
  const targetDate = req.query.date || new Date().toISOString().split('T')[0];
  const doctorId = req.query.doctor_id ? parseInt(req.query.doctor_id, 10) : null;

  try {
    // 1. Queue token status counts & priority breakdown
    let tokenSql = `
      SELECT
        COUNT(*) AS total_tokens,
        COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completed_tokens,
        COUNT(CASE WHEN status IN ('WAITING', 'APPROACHING') THEN 1 END) AS waiting_now,
        COUNT(CASE WHEN status = 'IN_CONSULTATION' THEN 1 END) AS in_consultation_now,
        COUNT(CASE WHEN status = 'CANCELLED' THEN 1 END) AS cancelled_count,
        COUNT(CASE WHEN status = 'SKIPPED' THEN 1 END) AS skipped_count,
        COUNT(CASE WHEN priority = 1 THEN 1 END) AS priority_count,
        COUNT(CASE WHEN priority = 0 THEN 1 END) AS normal_count
      FROM queue_tokens
      WHERE token_date = ?
    `;
    const tokenParams = [targetDate];

    if (doctorId) {
      tokenSql += ` AND doctor_id = ?`;
      tokenParams.push(doctorId);
    }

    const [tokenStats] = await pool.query(tokenSql, tokenParams);
    const ts = tokenStats[0] || {};

    // 2. Priority category breakdown
    let catSql = `
      SELECT priority_category, COUNT(*) AS count
      FROM queue_tokens
      WHERE token_date = ? AND priority = 1 AND priority_category IS NOT NULL
    `;
    const catParams = [targetDate];
    if (doctorId) {
      catSql += ` AND doctor_id = ?`;
      catParams.push(doctorId);
    }
    catSql += ` GROUP BY priority_category`;
    const [catRows] = await pool.query(catSql, catParams);
    const categoryBreakdown = {};
    catRows.forEach((r) => {
      categoryBreakdown[r.priority_category] = parseInt(r.count, 10);
    });

    // 3. Consultations averages (duration & wait time)
    let consultSql = `
      SELECT
        COUNT(c.id) AS completed_consultations,
        ROUND(AVG(c.duration_seconds) / 60, 1) AS avg_consultation_duration,
        ROUND(AVG(TIMESTAMPDIFF(SECOND, qt.created_at, c.started_at)) / 60, 1) AS avg_wait_time
      FROM consultations c
      JOIN queue_tokens qt ON qt.id = c.token_id
      WHERE qt.token_date = ? AND c.ended_at IS NOT NULL
    `;
    const consultParams = [targetDate];
    if (doctorId) {
      consultSql += ` AND c.doctor_id = ?`;
      consultParams.push(doctorId);
    }
    const [consultStats] = await pool.query(consultSql, consultParams);
    const cs = consultStats[0] || {};

    // 4. Busiest hour (by completed consultations)
    let hourSql = `
      SELECT
        HOUR(c.ended_at) AS hour,
        COUNT(*) AS completions
      FROM consultations c
      JOIN queue_tokens qt ON qt.id = c.token_id
      WHERE qt.token_date = ? AND c.ended_at IS NOT NULL
    `;
    const hourParams = [targetDate];
    if (doctorId) {
      hourSql += ` AND c.doctor_id = ?`;
      hourParams.push(doctorId);
    }
    hourSql += ` GROUP BY HOUR(c.ended_at) ORDER BY completions DESC LIMIT 1`;
    const [hourRows] = await pool.query(hourSql, hourParams);

    let busiestHour = null;
    if (hourRows.length > 0) {
      const h = hourRows[0].hour;
      const hNext = (h + 1) % 24;
      const pad = (n) => String(n).padStart(2, '0');
      busiestHour = {
        hour: h,
        formatted: `${pad(h)}:00 - ${pad(hNext)}:00`,
        completions: parseInt(hourRows[0].completions, 10),
      };
    }

    const summary = {
      date: targetDate,
      doctorId: doctorId || 'all',
      total_tokens: parseInt(ts.total_tokens || 0, 10),
      completed_consultations: parseInt(cs.completed_consultations || ts.completed_tokens || 0, 10),
      waiting_now: parseInt(ts.waiting_now || 0, 10),
      in_consultation_now: parseInt(ts.in_consultation_now || 0, 10),
      avg_wait_time: parseFloat(cs.avg_wait_time || 0),
      avg_consultation_duration: parseFloat(cs.avg_consultation_duration || 0),
      cancelled_count: parseInt(ts.cancelled_count || 0, 10),
      skipped_count: parseInt(ts.skipped_count || 0, 10),
      busiest_hour: busiestHour,
      priority_breakdown: {
        normal: parseInt(ts.normal_count || 0, 10),
        priority: parseInt(ts.priority_count || 0, 10),
        by_category: categoryBreakdown,
      },
    };

    return success(res, summary, 'Analytics summary retrieved successfully');
  } catch (err) {
    logger.error(`getSummary error: ${err.message}`);
    return next(err);
  }
}

/**
 * 2. getDoctorStats
 * GET /api/analytics/doctors?date=YYYY-MM-DD
 * Admin endpoint: per-doctor statistics
 */
async function getDoctorStats(req, res, next) {
  const targetDate = req.query.date || new Date().toISOString().split('T')[0];

  try {
    const [rows] = await pool.query(
      `SELECT
         d.id AS doctor_id,
         u.name AS doctor_name,
         dept.name AS department,
         d.is_available,
         d.queue_paused,
         COUNT(qt.id) AS total_tokens,
         COUNT(CASE WHEN qt.status = 'COMPLETED' THEN 1 END) AS completed,
         COUNT(CASE WHEN qt.status IN ('WAITING', 'APPROACHING') THEN 1 END) AS current_queue_length,
         ROUND(COALESCE(AVG(c.duration_seconds) / 60, 0), 1) AS avg_duration
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id AND dd.is_primary = TRUE
       LEFT JOIN departments dept ON dept.id = dd.department_id
       LEFT JOIN queue_tokens qt ON qt.doctor_id = d.id AND qt.token_date = ?
       LEFT JOIN consultations c ON c.token_id = qt.id AND c.ended_at IS NOT NULL
       GROUP BY d.id, u.name, dept.name, d.is_available, d.queue_paused
       ORDER BY d.id ASC`,
      [targetDate]
    );

    const stats = rows.map((r) => ({
      doctor_id: r.doctor_id,
      doctor_name: r.doctor_name,
      department: r.department || 'General',
      total_tokens: parseInt(r.total_tokens || 0, 10),
      completed: parseInt(r.completed || 0, 10),
      current_queue_length: parseInt(r.current_queue_length || 0, 10),
      avg_duration: parseFloat(r.avg_duration || 0),
      is_available: Boolean(r.is_available),
      queue_paused: Boolean(r.queue_paused),
    }));

    return success(res, stats, 'Doctor statistics retrieved successfully');
  } catch (err) {
    logger.error(`getDoctorStats error: ${err.message}`);
    return next(err);
  }
}

/**
 * 3. getWeeklySummary
 * GET /api/analytics/weekly
 * Admin endpoint: daily totals for the last 7 days
 */
async function getWeeklySummary(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT
         qt.token_date AS date,
         COUNT(qt.id) AS total,
         COUNT(CASE WHEN qt.status = 'COMPLETED' THEN 1 END) AS completed,
         ROUND(COALESCE(AVG(c.duration_seconds) / 60, 0), 1) AS avg_duration
       FROM queue_tokens qt
       LEFT JOIN consultations c ON c.token_id = qt.id AND c.ended_at IS NOT NULL
       WHERE qt.token_date >= DATE_SUB(CURDATE(), INTERVAL 6 DAY)
       GROUP BY qt.token_date
       ORDER BY qt.token_date ASC`
    );

    // Map existing rows by date string
    const dataByDate = {};
    rows.forEach((r) => {
      const dStr = typeof r.date === 'string' ? r.date : r.date.toISOString().split('T')[0];
      dataByDate[dStr] = {
        date: dStr,
        total: parseInt(r.total || 0, 10),
        completed: parseInt(r.completed || 0, 10),
        avg_duration: parseFloat(r.avg_duration || 0),
      };
    });

    // Ensure all 7 days are included sequentially
    const result = [];
    for (let i = 6; i >= 0; i--) {
      const d = new Date();
      d.setDate(d.getDate() - i);
      const dStr = d.toISOString().split('T')[0];

      if (dataByDate[dStr]) {
        result.push(dataByDate[dStr]);
      } else {
        result.push({
          date: dStr,
          total: 0,
          completed: 0,
          avg_duration: 0,
        });
      }
    }

    return success(res, result, 'Weekly analytics summary retrieved successfully');
  } catch (err) {
    logger.error(`getWeeklySummary error: ${err.message}`);
    return next(err);
  }
}

/**
 * 4. getPeakHours
 * GET /api/analytics/peak-hours
 * Admin endpoint: group token creation by hour over last 7 days
 */
async function getPeakHours(req, res, next) {
  try {
    const [rows] = await pool.query(
      `SELECT
         HOUR(created_at) AS hour,
         ROUND(COUNT(*) / 7, 1) AS avg_count,
         COUNT(*) AS total_count
       FROM queue_tokens
       WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)
       GROUP BY HOUR(created_at)
       ORDER BY hour ASC`
    );

    const pad = (n) => String(n).padStart(2, '0');
    const peakHours = rows.map((r) => ({
      hour: r.hour,
      hourFormatted: `${pad(r.hour)}:00 - ${pad((r.hour + 1) % 24)}:00`,
      avg_count: parseFloat(r.avg_count || 0),
      total_count: parseInt(r.total_count || 0, 10),
    }));

    return success(res, peakHours, 'Peak hours distribution retrieved successfully');
  } catch (err) {
    logger.error(`getPeakHours error: ${err.message}`);
    return next(err);
  }
}

module.exports = {
  getSummary,
  getDoctorStats,
  getWeeklySummary,
  getPeakHours,
};

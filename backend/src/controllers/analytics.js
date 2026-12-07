const pool = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

function getDateRange(query) {
  const to = query.to || new Date().toISOString().slice(0, 10);
  const end = new Date(`${to}T00:00:00.000Z`);
  const defaultFrom = new Date(end.getTime() - (6 * 24 * 60 * 60 * 1000)).toISOString().slice(0, 10);
  const from = query.from || defaultFrom;
  const start = new Date(`${from}T00:00:00.000Z`);
  const spanDays = Math.floor((end.getTime() - start.getTime()) / (24 * 60 * 60 * 1000)) + 1;
  if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || spanDays < 1) {
    throw ApiError.badRequest('The analytics date range is invalid');
  }
  if (spanDays > 31) throw ApiError.badRequest('Analytics date ranges cannot exceed 31 days');
  return { from, to };
}

const summary = asyncHandler(async (req, res) => {
  const { from, to } = getDateRange(req.query);
  const [[row]] = await pool.execute(
    `SELECT COUNT(*) AS total_tokens,
            COALESCE(SUM(qt.status = 'COMPLETED'), 0) AS completed_tokens,
            COALESCE(SUM(qt.status IN ('WAITING','APPROACHING','CALLED','IN_CONSULTATION')), 0) AS active_tokens,
            ROUND(AVG(CASE WHEN c.started_at IS NOT NULL
              THEN TIMESTAMPDIFF(SECOND, qt.created_at, c.started_at) / 60 END), 1) AS average_wait_minutes,
            ROUND(AVG(c.duration_seconds) / 60, 1) AS average_consultation_minutes
     FROM queue_tokens qt
     LEFT JOIN consultations c ON c.token_id = qt.id
     WHERE qt.token_date BETWEEN ? AND ?`,
    [from, to],
  );
  res.json({ success: true, data: { from, to, ...row } });
});

const doctors = asyncHandler(async (req, res) => {
  const { from, to } = getDateRange(req.query);
  const [rows] = await pool.execute(
    `SELECT d.id AS doctor_id, u.name AS doctor_name, COUNT(qt.id) AS total_tokens,
            COALESCE(SUM(qt.status = 'COMPLETED'), 0) AS completed_tokens,
            ROUND(AVG(CASE WHEN c.started_at IS NOT NULL
              THEN TIMESTAMPDIFF(SECOND, qt.created_at, c.started_at) / 60 END), 1) AS average_wait_minutes
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN queue_tokens qt ON qt.doctor_id = d.id AND qt.token_date BETWEEN ? AND ?
     LEFT JOIN consultations c ON c.token_id = qt.id
     GROUP BY d.id, u.name
     ORDER BY completed_tokens DESC, u.name`,
    [from, to],
  );
  res.json({ success: true, data: rows });
});

const weekly = asyncHandler(async (req, res) => {
  const { from, to } = getDateRange(req.query);
  const [rows] = await pool.execute(
    `SELECT token_date AS queue_date, COUNT(*) AS total_tokens,
            COALESCE(SUM(status = 'COMPLETED'), 0) AS completed_tokens
     FROM queue_tokens
     WHERE token_date BETWEEN ? AND ?
     GROUP BY token_date
     ORDER BY token_date`,
    [from, to],
  );
  res.json({ success: true, data: rows });
});

const peakHours = asyncHandler(async (req, res) => {
  const { from, to } = getDateRange(req.query);
  const [rows] = await pool.execute(
    `SELECT HOUR(created_at) AS hour, COUNT(*) AS total_tokens
     FROM queue_tokens
     WHERE token_date BETWEEN ? AND ?
     GROUP BY HOUR(created_at)
     ORDER BY hour`,
    [from, to],
  );
  res.json({ success: true, data: rows });
});

module.exports = { summary, doctors, weekly, peakHours, getDateRange };
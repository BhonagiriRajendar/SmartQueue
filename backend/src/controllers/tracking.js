const pool = require('../config/db');
const queueService = require('../services/queueService');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');

const getStatus = asyncHandler(async (req, res) => {
  const data = await queueService.getPatientStatus(req.params.qrSecret);
  const [notifications] = await pool.execute(
    `SELECT id, type, message, is_read, created_at FROM notifications
     WHERE token_id = ? ORDER BY created_at DESC LIMIT 20`,
    [data.id],
  );
  res.json({ success: true, data: { ...data, notifications } });
});

const readNotification = asyncHandler(async (req, res) => {
  const { qrSecret } = req.params;
  const [rows] = await pool.execute('SELECT id FROM queue_tokens WHERE qr_secret = ? LIMIT 1', [qrSecret]);
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  const [updated] = await pool.execute(
    'UPDATE notifications SET is_read = TRUE WHERE id = ? AND token_id = ?',
    [req.params.notificationId, rows[0].id],
  );
  if (!updated.affectedRows) throw ApiError.notFound('Notification not found');
  res.json({ success: true, data: { read: true } });
});

module.exports = { getStatus, readNotification };
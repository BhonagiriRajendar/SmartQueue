const pool = require('../config/db');
const queueService = require('../services/queueService');
const ApiError = require('../utils/ApiError');
const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notificationService');
const env = require('../config/env');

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

const setLanguage = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT patient_id FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [req.params.qrSecret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  await pool.execute(
    `INSERT INTO patient_language_preferences (patient_id, locale)
     VALUES (?, ?) ON DUPLICATE KEY UPDATE locale = VALUES(locale)`,
    [rows[0].patient_id, req.body.locale],
  );
  res.json({ success: true, data: { locale: req.body.locale } });
});

const updatePreferences = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT patient_id FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [req.params.qrSecret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  const data = await notificationService.updatePreferences(rows[0].patient_id, req.body);
  res.json({ success: true, data });
});

const subscribeDevice = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT patient_id FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [req.params.qrSecret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  const data = await notificationService.subscribeDevice(
    rows[0].patient_id,
    req.body.channel,
    req.body.endpoint_or_token,
    req.body.keys,
  );
  res.json({ success: true, data });
});

const getNotifications = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [req.params.qrSecret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  res.json({ success: true, data: await notificationService.history(rows[0].id) });
});

const getVapidKey = asyncHandler(async (req, res) => {
  const [rows] = await pool.execute(
    'SELECT id FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [req.params.qrSecret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  res.json({ success: true, data: { public_key: env.vapidPublicKey } });
});

module.exports = {
  getStatus,
  readNotification,
  setLanguage,
  updatePreferences,
  subscribeDevice,
  getNotifications,
  getVapidKey,
};
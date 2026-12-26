const pool = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');
const notificationService = require('../services/notificationService');
const env = require('../config/env');

const getForToken = asyncHandler(async (req, res) => {
  const tokenId = Number(req.query.token_id);
  if (!Number.isInteger(tokenId) || tokenId < 1) throw ApiError.badRequest('token_id is required');
  const [rows] = await pool.execute(
    `SELECT qt.id, d.user_id
     FROM queue_tokens qt JOIN doctors d ON d.id = qt.doctor_id
     WHERE qt.id = ? LIMIT 1`,
    [tokenId],
  );
  if (!rows[0]) throw ApiError.notFound('Queue token not found');
  if (req.user.role === 'doctor' && Number(req.user.id) !== Number(rows[0].user_id)) {
    throw ApiError.forbidden('This queue token belongs to another doctor');
  }
  res.json({ success: true, data: await notificationService.history(tokenId) });
});

const markRead = asyncHandler(async (req, res) => {
  const tokenId = Number(req.body.token_id);
  const data = await notificationService.markRead(tokenId, req.params.id);
  res.json({ success: true, data });
});

const subscribe = asyncHandler(async (req, res) => {
  const patientId = Number(req.body.patient_id);
  const data = await notificationService.subscribeDevice(
    patientId,
    req.body.channel,
    req.body.endpoint_or_token,
    req.body.keys,
  );
  res.json({ success: true, data });
});

const vapidKey = asyncHandler(async (req, res) => {
  res.json({ success: true, data: { public_key: env.vapidPublicKey } });
});

module.exports = { getForToken, markRead, subscribe, vapidKey };
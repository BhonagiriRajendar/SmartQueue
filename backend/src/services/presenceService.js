const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const { withTransaction } = require('./queueService');
const notificationService = require('./notificationService');

const ALLOWED_STATUS = [
  'NOT_CHECKED_IN',
  'PRESENT',
  'CALLED',
  'IN_CONSULTATION',
  'ABSENT',
  'COMPLETED',
];

const TRANSITIONS = {
  NOT_CHECKED_IN: ['PRESENT', 'ABSENT'],
  PRESENT: ['CALLED', 'ABSENT'],
  CALLED: ['IN_CONSULTATION', 'ABSENT'],
  IN_CONSULTATION: ['COMPLETED'],
  ABSENT: ['PRESENT'],
  COMPLETED: [],
};

function validatePresenceTransition(oldStatus, newStatus) {
  if (!ALLOWED_STATUS.includes(newStatus)) {
    throw ApiError.badRequest('Unsupported presence status');
  }
  if (!TRANSITIONS[oldStatus]?.includes(newStatus)) {
    throw ApiError.conflict(`Presence cannot change from ${oldStatus} to ${newStatus}`);
  }
}

async function updatePresence(tokenId, status, actor, reason = null) {
  return withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT qt.id, qt.doctor_id, qt.presence_status, d.user_id
       FROM queue_tokens qt JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ? LIMIT 1 FOR UPDATE`,
      [tokenId],
    );
    const token = rows[0];
    if (!token) throw ApiError.notFound('Queue token not found');
    if (actor.role === 'doctor' && Number(actor.id) !== Number(token.user_id)) {
      throw ApiError.forbidden('This queue token belongs to another doctor');
    }
    validatePresenceTransition(token.presence_status, status);

    const presenceFields = {
      PRESENT: 'checked_in_at',
      ABSENT: 'absent_at',
    };
    const timestampField = presenceFields[status];
    const sql = timestampField
      ? `UPDATE queue_tokens SET presence_status = ?, presence_updated_at = NOW(), ${timestampField} = NOW() WHERE id = ?`
      : 'UPDATE queue_tokens SET presence_status = ?, presence_updated_at = NOW() WHERE id = ?';
    await connection.execute(sql, [status, token.id]);
    await connection.execute(
      `INSERT INTO presence_logs (token_id, old_status, new_status, changed_by, reason)
       VALUES (?, ?, ?, ?, ?)`,
      [token.id, token.presence_status, status, actor.id, reason],
    );
    if (status === 'ABSENT') {
      await connection.execute(
        `INSERT INTO no_show_logs (token_id, action, reason, changed_by)
         VALUES (?, 'ABSENT', ?, ?)`,
        [token.id, reason || 'Marked absent by authorized staff', actor.id],
      );
    }
    return { token_id: token.id, presence_status: status };
  }).then(async (result) => {
    await notificationService.createNotification({
      tokenId,
      type: 'presence',
      message: status === 'PRESENT'
        ? 'Your arrival was confirmed.'
        : 'Your presence status was updated.',
      dedupeKey: `presence:${tokenId}:${status}`,
    });
    return result;
  });
}

async function checkInBySecret(secret, actor = null) {
  const [rows] = await pool.execute(
    'SELECT id, presence_status FROM queue_tokens WHERE qr_secret = ? LIMIT 1',
    [secret],
  );
  if (!rows[0]) throw ApiError.notFound('Tracking link is invalid or expired');
  if (rows[0].presence_status !== 'NOT_CHECKED_IN') {
    throw ApiError.conflict('This token has already been checked in');
  }
  return updatePresence(rows[0].id, 'PRESENT', actor || { id: null, role: 'patient' }, 'Secure digital check-in');
}

module.exports = {
  ALLOWED_STATUS,
  validatePresenceTransition,
  updatePresence,
  checkInBySecret,
};

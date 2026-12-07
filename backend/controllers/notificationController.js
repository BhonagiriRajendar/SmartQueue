const pool = require('../config/db');
const { success, error, notFound, badRequest } = require('../utils/responseHelper');
const { getVapidPublicKey } = require('../services/notificationService');
const logger = require('../utils/logger');

// In-memory subscription cache for fast push notification lookups
const memoryPushSubscriptions = new Map();

/**
 * 1. getNotifications
 * GET /api/notifications?token_id=X
 * Public endpoint
 */
async function getNotifications(req, res, next) {
  const tokenId = parseInt(req.query.token_id || req.params.tokenId, 10);

  if (!tokenId) {
    return badRequest(res, 'token_id query parameter is required');
  }

  try {
    const [rows] = await pool.query(
      `SELECT id, token_id, type, message, is_read, push_sent, created_at
       FROM notifications
       WHERE token_id = ?
       ORDER BY created_at DESC`,
      [tokenId]
    );

    return success(res, rows, 'Notifications retrieved successfully');
  } catch (err) {
    logger.error(`getNotifications error: ${err.message}`);
    return next(err);
  }
}

/**
 * 2. markRead
 * PUT /api/notifications/:id/read
 */
async function markRead(req, res, next) {
  const notificationId = parseInt(req.params.id, 10);

  if (!notificationId) {
    return badRequest(res, 'Valid notification ID is required');
  }

  try {
    const [result] = await pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE id = ?`,
      [notificationId]
    );

    if (result.affectedRows === 0) {
      return notFound(res, 'Notification not found');
    }

    return success(res, { id: notificationId, is_read: true }, 'Notification marked as read');
  } catch (err) {
    logger.error(`markRead error: ${err.message}`);
    return next(err);
  }
}

/**
 * 3. markAllRead
 * PUT /api/notifications/mark-all-read?token_id=X
 */
async function markAllRead(req, res, next) {
  const tokenId = parseInt(req.query.token_id || req.body.token_id, 10);

  if (!tokenId) {
    return badRequest(res, 'token_id parameter is required');
  }

  try {
    const [result] = await pool.query(
      `UPDATE notifications SET is_read = TRUE WHERE token_id = ?`,
      [tokenId]
    );

    return success(
      res,
      { tokenId, updatedCount: result.affectedRows },
      'All notifications marked as read'
    );
  } catch (err) {
    logger.error(`markAllRead error: ${err.message}`);
    return next(err);
  }
}

/**
 * 4. subscribeWebPush
 * POST /api/notifications/subscribe
 * Body: { token_id?, qr_secret?, subscription }
 */
async function subscribeWebPush(req, res, next) {
  const { token_id, qr_secret, subscription } = req.body;

  if (!subscription || !subscription.endpoint) {
    return badRequest(res, 'Valid Web Push subscription object is required');
  }

  if (!token_id && !qr_secret) {
    return badRequest(res, 'Either token_id or qr_secret is required');
  }

  try {
    const subJson = typeof subscription === 'string' ? subscription : JSON.stringify(subscription);

    // Save in in-memory map
    if (token_id) {
      memoryPushSubscriptions.set(String(token_id), subscription);
    }
    if (qr_secret) {
      memoryPushSubscriptions.set(String(qr_secret), subscription);
    }

    // Attempt to update queue_tokens table if push_subscription column exists
    try {
      if (qr_secret) {
        await pool.query(
          `UPDATE queue_tokens SET push_subscription = ? WHERE qr_secret = ?`,
          [subJson, qr_secret]
        );
      } else if (token_id) {
        await pool.query(
          `UPDATE queue_tokens SET push_subscription = ? WHERE id = ?`,
          [subJson, token_id]
        );
      }
    } catch (colErr) {
      // Column may not exist in standard schema; in-memory storage provides fallback
      logger.debug(`push_subscription column not found in queue_tokens, using memory cache: ${colErr.message}`);
    }

    return success(res, { subscribed: true }, 'Web push subscription saved successfully');
  } catch (err) {
    logger.error(`subscribeWebPush error: ${err.message}`);
    return next(err);
  }
}

/**
 * 5. getVapidKey
 * GET /api/notifications/vapid-key
 * Returns the VAPID public key for frontend subscription
 */
async function getVapidKey(req, res) {
  const publicKey = getVapidPublicKey();

  if (!publicKey) {
    return error(res, 'VAPID public key not configured on server', 503);
  }

  return success(res, { publicKey }, 'VAPID public key retrieved successfully');
}

module.exports = {
  getNotifications,
  markRead,
  markAllRead,
  subscribeWebPush,
  getVapidKey,
  memoryPushSubscriptions,
};

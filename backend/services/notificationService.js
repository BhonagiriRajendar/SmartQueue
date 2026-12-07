const pool = require('../config/db');
const { getIO } = require('../config/socket');
const webpush = require('web-push');
const logger = require('../utils/logger');

// Initialize Web Push with VAPID keys
if (process.env.VAPID_PUBLIC_KEY && process.env.VAPID_PRIVATE_KEY) {
  webpush.setVapidDetails(
    process.env.VAPID_EMAIL || 'mailto:admin@smartqueue.com',
    process.env.VAPID_PUBLIC_KEY,
    process.env.VAPID_PRIVATE_KEY
  );
} else {
  logger.warn('VAPID keys not configured. Web push notifications disabled.');
}

/**
 * Create an in-app notification for a token and emit it via Socket.IO.
 *
 * @param {number} tokenId
 * @param {string} type - 'approaching'|'called'|'delayed'|'skipped'|'recalled'|'general'
 * @param {string} message
 * @param {string} qrSecret - Used to emit to the token's Socket.IO room
 * @returns {Promise<number>} Notification ID
 */
async function createNotification(tokenId, type, message, qrSecret) {
  const [result] = await pool.query(
    `INSERT INTO notifications (token_id, type, message) VALUES (?, ?, ?)`,
    [tokenId, type, message]
  );

  const notificationId = result.insertId;

  // Emit real-time notification via Socket.IO
  try {
    const io = getIO();
    io.to(`token:${qrSecret}`).emit('notification:new', {
      id: notificationId,
      tokenId,
      type,
      message,
      createdAt: new Date().toISOString(),
    });
  } catch (err) {
    logger.warn(`Socket.IO emit failed for notification: ${err.message}`);
  }

  return notificationId;
}

/**
 * Send a push notification to a subscribed endpoint.
 * Does nothing if Web Push is not configured.
 *
 * @param {object} subscription - PushSubscription object (endpoint, keys)
 * @param {string} title
 * @param {string} body
 * @param {string} [url] - URL to open when notification is clicked
 * @returns {Promise<boolean>} true if sent successfully
 */
async function sendPushNotification(subscription, title, body, url = '/') {
  if (!process.env.VAPID_PUBLIC_KEY || !process.env.VAPID_PRIVATE_KEY) {
    return false;
  }

  const payload = JSON.stringify({
    title,
    body,
    icon: '/icons/icon-192x192.png',
    badge: '/icons/badge-72x72.png',
    url,
    timestamp: Date.now(),
  });

  try {
    await webpush.sendNotification(subscription, payload);
    return true;
  } catch (err) {
    if (err.statusCode === 410) {
      // Subscription expired — caller should remove it
      logger.info(`Push subscription expired for endpoint: ${subscription.endpoint?.slice(0, 60)}...`);
    } else {
      logger.error(`Push notification failed: ${err.message}`);
    }
    return false;
  }
}

/**
 * Notify a patient when 3 or fewer patients are ahead of them.
 *
 * @param {number} tokenId
 * @param {string} qrSecret
 * @param {number} patientsAhead
 */
async function notifyApproaching(tokenId, qrSecret, patientsAhead) {
  const message =
    patientsAhead === 0
      ? 'You are next! Please proceed to the consultation room.'
      : `Only ${patientsAhead} patient${patientsAhead > 1 ? 's' : ''} ahead of you. Please be ready.`;

  // Update status to APPROACHING if still WAITING
  await pool.query(
    `UPDATE queue_tokens SET status = 'APPROACHING' WHERE id = ? AND status = 'WAITING'`,
    [tokenId]
  );

  await createNotification(tokenId, 'approaching', message, qrSecret);
}

/**
 * Notify a patient that they have been called.
 *
 * @param {number} tokenId
 * @param {string} qrSecret
 * @param {number} tokenNumber
 * @param {string} doctorName
 */
async function notifyCalled(tokenId, qrSecret, tokenNumber, doctorName) {
  const message = `Token #${tokenNumber} — Your turn has arrived! Please proceed to Dr. ${doctorName}.`;
  await createNotification(tokenId, 'called', message, qrSecret);
}

/**
 * Notify a patient that the queue has been delayed.
 *
 * @param {number} tokenId
 * @param {string} qrSecret
 * @param {number} additionalMinutes
 */
async function notifyDelayed(tokenId, qrSecret, additionalMinutes) {
  const message = `The queue is running approximately ${additionalMinutes} minutes behind schedule. We apologize for the inconvenience.`;
  await createNotification(tokenId, 'delayed', message, qrSecret);
}

/**
 * Get unread notifications for a token.
 *
 * @param {number} tokenId
 * @returns {Promise<Array>}
 */
async function getNotifications(tokenId) {
  const [rows] = await pool.query(
    `SELECT id, type, message, is_read, created_at
     FROM notifications WHERE token_id = ?
     ORDER BY created_at DESC`,
    [tokenId]
  );
  return rows;
}

/**
 * Mark a notification as read.
 *
 * @param {number} notificationId
 * @returns {Promise<void>}
 */
async function markNotificationRead(notificationId) {
  await pool.query(`UPDATE notifications SET is_read = TRUE WHERE id = ?`, [notificationId]);
}

/**
 * Get the VAPID public key for frontend subscription.
 * @returns {string|null}
 */
function getVapidPublicKey() {
  return process.env.VAPID_PUBLIC_KEY || null;
}

module.exports = {
  createNotification,
  sendPushNotification,
  notifyApproaching,
  notifyCalled,
  notifyDelayed,
  getNotifications,
  markNotificationRead,
  getVapidPublicKey,
};

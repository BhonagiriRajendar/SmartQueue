const webpush = require('web-push');
const pool = require('../config/db');
const env = require('../config/env');
const ApiError = require('../utils/ApiError');
const { emitNotification } = require('./realtimeService');

const MESSAGE_TEMPLATES = {
  registered: {
    en: 'Your patient visit was registered successfully.',
    te: 'మీ రోగి సందర్శన విజయవంతంగా నమోదు చేయబడింది.',
    hi: 'आपकी रोगी यात्रा सफलतापूर्वक पंजीकृत हुई।',
  },
  joined: {
    en: 'Your token was added to the queue.',
    te: 'మీ టోకెన్ వరుసలో జోడించబడింది.',
    hi: 'आपका टोकन कतार में जोड़ दिया गया है।',
  },
  approaching: {
    en: 'Your turn is approaching. Please be ready.',
    te: 'మీ వంతు త్వరలో వస్తోంది. దయచేసి సిద్ధంగా ఉండండి.',
    hi: 'आपकी बारी आ रही है। कृपया तैयार रहें।',
  },
  called: {
    en: 'Your token has been called. Please proceed to the consultation area.',
    te: 'మీ టోకెన్ పిలవబడింది. దయచేసి консультаన ప్రాంతానికి వెళ్లండి.',
    hi: 'आपका टोकन बुलाया गया है। कृपया परामर्श क्षेत्र में जाएं।',
  },
  skipped: {
    en: 'You were marked skipped. Please contact reception.',
    te: 'మీరు దాటవేయబడ్డారు. దయచేసి రిసెప్షన్‌ను సంప్రదించండి.',
    hi: 'आपको छोड़ दिया गया है। कृपया रिसेप्शन से संपर्क करें।',
  },
  recalled: {
    en: 'You have been returned to the waiting queue.',
    te: 'మీరు మళ్లీ వెయిటింగ్ వరుసకు తీసుకువచ్చారు.',
    hi: 'आपको फिर से प्रतीक्षा कतार में भेज दिया गया है।',
  },
  completed: {
    en: 'Your consultation is completed.',
    te: 'మీ консультаన పూర్తయింది.',
    hi: 'आपका परामर्श पूरा हो गया है।',
  },
  doctor_unavailable: {
    en: 'Your doctor availability changed. Your estimated waiting time was updated.',
    te: 'మీ వైద్యుడి లభ్యత మారింది. అంచనా వేయబడిన సమయం నవీకరించబడింది.',
    hi: 'आपके चिकित्सक की उपलब्धता बदली है। अनुमानित प्रतीक्षा समय अद्यतन हुआ है।',
  },
  reassigned: {
    en: 'Your queue assignment changed. Your updated estimate is available.',
    te: 'మీ వరుస నియామకం మారింది. నవీకరించిన అంచనా అందుబాటులో ఉంది.',
    hi: 'आपकी कतार नियुक्ति बदल गई है। अद्यतन अनुमान उपलब्ध है।',
  },
};

function configureWebPush() {
  if (env.vapidPublicKey && env.vapidPrivateKey) {
    webpush.setVapidDetails(env.vapidEmail, env.vapidPublicKey, env.vapidPrivateKey);
  }
}

async function createNotification({
  tokenId,
  type,
  message,
  locale = 'en',
  dedupeKey = null,
  channel = 'in_app',
  connection = pool,
}) {
  const [languageRows] = await connection.execute(
    `SELECT plp.locale
     FROM queue_tokens qt
     LEFT JOIN patient_language_preferences plp ON plp.patient_id = qt.patient_id
     WHERE qt.id = ? LIMIT 1`,
    [tokenId],
  );
  const selectedLocale = ['en', 'te', 'hi'].includes(languageRows[0]?.locale)
    ? languageRows[0].locale
    : locale;
  const localizedMessage = MESSAGE_TEMPLATES[type]?.[selectedLocale] || message;
  const [result] = await connection.execute(
    `INSERT INTO notifications
       (token_id, type, channel, delivery_status, message, locale, dedupe_key, delivered_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, CASE WHEN ? = 'in_app' THEN NOW() ELSE NULL END)
     ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
    [tokenId, type, channel, channel === 'in_app' ? 'delivered' : 'queued',
      localizedMessage, selectedLocale, dedupeKey, channel],
  );
  const [rows] = await connection.execute(
    'SELECT id, token_id, type, channel, delivery_status, message, locale, created_at FROM notifications WHERE id = ?',
    [result.insertId],
  );
  if (connection === pool) {
    const [tokenRows] = await connection.execute(
      'SELECT qr_secret FROM queue_tokens WHERE id = ? LIMIT 1',
      [tokenId],
    );
    emitNotification(tokenRows[0]?.qr_secret, rows[0]);
  }
  if (channel === 'in_app') {
    const [patientRows] = await connection.execute(
      `SELECT qt.patient_id, np.web_push, np.fcm, np.sms
       FROM queue_tokens qt
       LEFT JOIN notification_preferences np ON np.patient_id = qt.patient_id
       WHERE qt.id = ? LIMIT 1`,
      [tokenId],
    );
    const patient = patientRows[0];
    for (const optionalChannel of ['web_push', 'fcm', 'sms']) {
      if (!patient || !patient[optionalChannel]) continue;
      await connection.execute(
        `INSERT INTO notifications
           (token_id, type, channel, delivery_status, message, locale, dedupe_key)
         VALUES (?, ?, ?, 'queued', ?, ?, ?)
         ON DUPLICATE KEY UPDATE id = LAST_INSERT_ID(id)`,
        [tokenId, type, optionalChannel, localizedMessage, selectedLocale,
          dedupeKey ? `${dedupeKey}:${optionalChannel}` : null],
      );
    }
  }
  return rows[0];
}

async function claimNotification(id) {
  const [updated] = await pool.execute(
    `UPDATE notifications
     SET delivery_status = 'sending', attempts = attempts + 1
     WHERE id = ? AND delivery_status IN ('queued','failed')`,
    [id],
  );
  if (!updated.affectedRows) return null;
  const [rows] = await pool.execute(
    `SELECT n.*, qt.patient_id
     FROM notifications n JOIN queue_tokens qt ON qt.id = n.token_id
     WHERE n.id = ? LIMIT 1`,
    [id],
  );
  return rows[0] || null;
}

async function markDelivery(id, status, error = null) {
  await pool.execute(
    `UPDATE notifications
     SET delivery_status = ?, last_error = ?, delivered_at = CASE WHEN ? = 'delivered' THEN NOW() ELSE delivered_at END,
         next_retry_at = CASE WHEN ? = 'failed' THEN DATE_ADD(NOW(), INTERVAL 5 MINUTE) ELSE NULL END
     WHERE id = ?`,
    [status, error, status, status, id],
  );
}

async function deliverNotification(id) {
  const notification = await claimNotification(id);
  if (!notification || notification.channel === 'in_app') return notification;
  let devices;
  if (notification.channel === 'sms') {
    const [preferences] = await pool.execute(
      'SELECT phone_number FROM notification_preferences WHERE patient_id = ? LIMIT 1',
      [notification.patient_id],
    );
    devices = preferences[0]?.phone_number
      ? [{ endpoint_or_token: preferences[0].phone_number }]
      : [];
  } else {
    const [rows] = await pool.execute(
      `SELECT channel, endpoint_or_token, p256dh, auth
       FROM notification_devices
       WHERE patient_id = ? AND channel = ? AND is_active = TRUE`,
      [notification.patient_id, notification.channel],
    );
    devices = rows;
  }
  if (!devices.length) {
    await markDelivery(id, 'disabled', 'No active device is configured');
    return { ...notification, delivery_status: 'disabled' };
  }

  try {
    if (notification.channel === 'web_push') {
      configureWebPush();
      if (!env.vapidPublicKey || !env.vapidPrivateKey) {
        throw new Error('Web Push VAPID keys are not configured');
      }
      await Promise.all(devices.map((device) => webpush.sendNotification({
        endpoint: device.endpoint_or_token,
        keys: { p256dh: device.p256dh, auth: device.auth },
      }, JSON.stringify({ title: 'SmartQueue', body: notification.message }))));
    } else if (notification.channel === 'fcm') {
      if (!env.fcmServerKey || !env.fcmEndpoint) throw new Error('FCM is not configured');
      await Promise.all(devices.map((device) => fetch(env.fcmEndpoint, {
        method: 'POST',
        headers: { Authorization: `key=${env.fcmServerKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: device.endpoint_or_token, notification: { title: 'SmartQueue', body: notification.message } }),
      }).then((response) => {
        if (!response.ok) throw new Error(`FCM returned ${response.status}`);
      })));
    } else if (notification.channel === 'sms') {
      if (!env.smsEndpoint || !env.smsApiKey) throw new Error('SMS provider is not configured');
      await Promise.all(devices.map((device) => fetch(env.smsEndpoint, {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.smsApiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ to: device.endpoint_or_token, message: notification.message }),
      }).then((response) => {
        if (!response.ok) throw new Error(`SMS provider returned ${response.status}`);
      })));
    }
    await markDelivery(id, 'delivered');
    return { ...notification, delivery_status: 'delivered' };
  } catch (error) {
    await markDelivery(id, 'failed', error.message);
    return { ...notification, delivery_status: 'failed', last_error: error.message };
  }
}

async function retryFailedNotifications(limit = 100) {
  const [rows] = await pool.execute(
    `SELECT id FROM notifications
     WHERE delivery_status IN ('queued','failed') AND attempts < 5
       AND (next_retry_at IS NULL OR next_retry_at <= NOW())
     ORDER BY next_retry_at LIMIT ?`,
    [limit],
  );
  for (const row of rows) await deliverNotification(row.id);
  return rows.length;
}

async function updatePreferences(patientId, preferences) {
  await pool.execute(
    `INSERT INTO notification_preferences
       (patient_id, in_app, web_push, fcm, sms, phone_number)
     VALUES (?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE in_app = VALUES(in_app), web_push = VALUES(web_push),
       fcm = VALUES(fcm), sms = VALUES(sms), phone_number = VALUES(phone_number)`,
    [patientId, preferences.in_app ? 1 : 0, preferences.web_push ? 1 : 0,
      preferences.fcm ? 1 : 0, preferences.sms ? 1 : 0, preferences.phone_number || null],
  );
  const [rows] = await pool.execute(
    'SELECT * FROM notification_preferences WHERE patient_id = ? LIMIT 1',
    [patientId],
  );
  return rows[0];
}

async function subscribeDevice(patientId, channel, endpointOrToken, keys = {}) {
  if (!['web_push', 'fcm', 'sms'].includes(channel)) throw ApiError.badRequest('Unsupported notification channel');
  await pool.execute(
    `INSERT INTO notification_devices
       (patient_id, channel, endpoint_or_token, p256dh, auth)
     VALUES (?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE p256dh = VALUES(p256dh), auth = VALUES(auth), is_active = TRUE`,
    [patientId, channel, endpointOrToken, keys.p256dh || null, keys.auth || null],
  );
  return { subscribed: true, channel };
}

async function history(tokenId) {
  const [rows] = await pool.execute(
    `SELECT id, type, channel, delivery_status, attempts, message, locale, is_read,
            delivered_at, next_retry_at, created_at
     FROM notifications WHERE token_id = ? ORDER BY created_at DESC LIMIT 100`,
    [tokenId],
  );
  return rows;
}

async function markRead(tokenId, notificationId) {
  const [result] = await pool.execute(
    'UPDATE notifications SET is_read = TRUE, read_at = NOW() WHERE id = ? AND token_id = ?',
    [notificationId, tokenId],
  );
  if (!result.affectedRows) throw ApiError.notFound('Notification not found');
  return { read: true };
}

module.exports = {
  createNotification,
  deliverNotification,
  retryFailedNotifications,
  updatePreferences,
  subscribeDevice,
  history,
  markRead,
};
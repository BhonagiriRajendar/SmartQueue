const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const { createTrackingSecret } = require('../utils/crypto');
const { createQrDataUrl, trackingUrl } = require('./qrService');
const { countPatientsAhead, estimateWaitMinutes, ACTIVE_STATUSES } = require('./estimateService');
const { emitQueueChanged } = require('./realtimeService');
const priorityService = require('./priorityService');
const notificationService = require('./notificationService');

const statusNames = {
  WAITING: 'Waiting',
  APPROACHING: 'Approaching',
  CALLED: 'Called',
  IN_CONSULTATION: 'In consultation',
  COMPLETED: 'Completed',
  SKIPPED: 'Skipped',
  CANCELLED: 'Cancelled',
};

const QUEUE_TRANSITIONS = {
  call: ['WAITING', 'APPROACHING'],
  approach: ['WAITING'],
  start: ['CALLED'],
  complete: ['IN_CONSULTATION'],
  skip: ['CALLED', 'APPROACHING'],
  recall: ['SKIPPED'],
  cancel: ['WAITING', 'APPROACHING', 'SKIPPED'],
  expire: ['WAITING'],
};

function isRetryableTransactionError(error) {
  return ['ER_LOCK_DEADLOCK', 'ER_LOCK_WAIT_TIMEOUT'].includes(error?.code);
}

function validateQueueTransition(status, action) {
  const allowed = QUEUE_TRANSITIONS[action];
  if (!allowed) throw ApiError.badRequest('Unsupported queue action');
  if (!allowed.includes(status)) {
    throw ApiError.conflict(`The ${action} action is not valid from status ${status}`);
  }
}

async function withTransaction(work, { maxAttempts = 3, retryDelayMs = 50 } = {}) {
  let lastError;
  for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
    const connection = await pool.getConnection();
    try {
      await connection.beginTransaction();
      const result = await work(connection);
      await connection.commit();
      return result;
    } catch (error) {
      await connection.rollback();
      lastError = error;
      if (!isRetryableTransactionError(error) || attempt === maxAttempts) throw error;
      await new Promise((resolve) => setTimeout(resolve, retryDelayMs * (2 ** (attempt - 1))));
    } finally {
      connection.release();
    }
  }
  throw lastError;
}

async function createToken({ patientId, doctorId, departmentId, priorityCategory, priorityReason, staffId }) {
  const secret = createTrackingSecret();
  const qrDataUrl = await createQrDataUrl(secret);
  const created = await withTransaction(async (connection) => {
    const [assignments] = await connection.execute(
      `SELECT d.id, d.is_available, dep.is_active AS department_active
       FROM doctors d
       JOIN doctor_departments dd ON dd.doctor_id = d.id
       JOIN departments dep ON dep.id = dd.department_id
       WHERE d.id = ? AND dep.id = ? LIMIT 1 FOR UPDATE`,
      [doctorId, departmentId],
    );
    if (!assignments[0] || !assignments[0].department_active) {
      throw ApiError.badRequest('The selected doctor is not assigned to this active department');
    }
    if (!assignments[0].is_available) throw ApiError.conflict('The selected doctor is unavailable');

    const [patients] = await connection.execute('SELECT id FROM patients WHERE id = ? LIMIT 1', [patientId]);
    if (!patients[0]) throw ApiError.notFound('Patient not found');

    const [settingsRows] = await connection.execute(
      'SELECT max_tokens_per_day, daily_reset FROM queue_settings WHERE doctor_id = ? LIMIT 1',
      [doctorId],
    );
    const maxTokens = settingsRows[0]?.max_tokens_per_day || 50;
    const dailyReset = settingsRows[0]?.daily_reset !== 0;
    let tokenNumber;
    if (dailyReset) {
      const [[currentDay]] = await connection.execute(
        'SELECT COALESCE(MAX(token_number), 0) + 1 AS next_number FROM queue_tokens WHERE doctor_id = ? AND token_date = CURDATE()',
        [doctorId],
      );
      await connection.execute(
        `INSERT INTO token_sequences (doctor_id, token_date, next_number)
         VALUES (?, CURDATE(), ?)
         ON DUPLICATE KEY UPDATE next_number = GREATEST(next_number, VALUES(next_number))`,
        [doctorId, currentDay.next_number],
      );
      const [lockedRows] = await connection.execute(
        'SELECT next_number FROM token_sequences WHERE doctor_id = ? AND token_date = CURDATE() FOR UPDATE',
        [doctorId],
      );
      tokenNumber = Number(lockedRows[0].next_number);
      if (tokenNumber > maxTokens) {
        throw ApiError.conflict('The daily token limit for this doctor has been reached');
      }
      await connection.execute(
        'UPDATE token_sequences SET next_number = next_number + 1 WHERE doctor_id = ? AND token_date = CURDATE()',
        [doctorId],
      );
    } else {
      const [[dailyCount]] = await connection.execute(
        'SELECT COUNT(*) AS issued_today FROM queue_tokens WHERE doctor_id = ? AND token_date = CURDATE()',
        [doctorId],
      );
      if (Number(dailyCount.issued_today) >= maxTokens) {
        throw ApiError.conflict('The daily token limit for this doctor has been reached');
      }
      const [[sequence]] = await connection.execute(
        'SELECT COALESCE(MAX(token_number), 0) + 1 AS next_number FROM queue_tokens WHERE doctor_id = ?',
        [doctorId],
      );
      tokenNumber = Number(sequence.next_number);
    }
    if (tokenNumber > 65535) {
      throw ApiError.conflict('The daily token limit for this doctor has been reached');
    }

    const priority = priorityCategory ? 1 : 0;
    const [insert] = await connection.execute(
      `INSERT INTO queue_tokens
       (token_number, qr_secret, patient_id, doctor_id, department_id, priority, priority_category, token_date)
       VALUES (?, ?, ?, ?, ?, ?, ?, CURDATE())`,
      [tokenNumber, secret, patientId, doctorId, departmentId, priority, priorityCategory || null],
    );
    if (priorityCategory) {
      await connection.execute(
        `INSERT INTO priority_audit_logs
         (token_id, changed_by, old_priority, new_priority, old_category, new_category, reason)
         VALUES (?, ?, 0, 1, NULL, ?, ?)`,
        [insert.insertId, staffId, priorityCategory, priorityReason || 'Priority assigned at registration'],
      );
    }
    return { qr_secret: secret, doctor_id: doctorId };
  });

  const status = await getPatientStatus(created.qr_secret);
  await notificationService.createNotification({
    tokenId: status.id,
    type: 'registered',
    message: 'Your patient visit was registered successfully.',
    dedupeKey: `registered:${status.id}`,
  });
  await notificationService.createNotification({
    tokenId: status.id,
    type: 'joined',
    message: 'Your token was added to the queue.',
    dedupeKey: `joined:${status.id}`,
  });
  notifyQueueChanged(created.doctor_id).catch((error) => console.error('Queue refresh failed:', error));
  return { ...status, qr_data_url: qrDataUrl, tracking_url: trackingUrl(secret) };
}

async function getPatientStatus(secret) {
  const [tokens] = await pool.execute(
    `SELECT qt.id, qt.token_number, qt.qr_secret, qt.doctor_id, qt.department_id, qt.token_date,
            qt.status, qt.priority, qt.created_at, qt.called_at, d.queue_paused, d.is_available,
            qt.presence_status, qt.presence_updated_at, qt.checked_in_at, qt.absent_at,
            u.name AS doctor_name, dep.name AS department_name
     FROM queue_tokens qt
     JOIN doctors d ON d.id = qt.doctor_id
     JOIN users u ON u.id = d.user_id
     JOIN departments dep ON dep.id = qt.department_id
     WHERE qt.qr_secret = ? LIMIT 1`,
    [secret],
  );
  const token = tokens[0];
  if (!token) throw ApiError.notFound('Tracking link is invalid or expired');

  const [queue] = await pool.execute(
    `SELECT id, status, priority, queue_order_at AS created_at
     FROM queue_tokens
     WHERE doctor_id = ? AND token_date = ? AND status IN ('WAITING','APPROACHING','CALLED','IN_CONSULTATION')
     ORDER BY priority DESC, queue_order_at ASC, id ASC`,
    [token.doctor_id, token.token_date],
  );
  const patientsAhead = countPatientsAhead(token, queue);
  const [[settings]] = await pool.execute(
    `SELECT fallback_duration_minutes, priority_fairness_interval, priority_escalation_minutes
     FROM queue_settings WHERE doctor_id = ? LIMIT 1`,
    [token.doctor_id],
  );
  const [durationRows] = await pool.execute(
    `SELECT duration_seconds FROM consultations
     WHERE doctor_id = ? AND ended_at IS NOT NULL AND duration_seconds > 0
     ORDER BY ended_at DESC LIMIT 10`,
    [token.doctor_id],
  );
  const [departmentDurationRows] = await pool.execute(
    `SELECT c.duration_seconds FROM consultations c
     JOIN queue_tokens qt ON qt.id = c.token_id
     WHERE qt.department_id = ? AND c.ended_at IS NOT NULL AND c.duration_seconds > 0
     ORDER BY c.ended_at DESC LIMIT 10`,
    [token.department_id],
  );
  const [[activeConsultation]] = await pool.execute(
    `SELECT c.started_at FROM consultations c
     JOIN queue_tokens qt ON qt.id = c.token_id
     WHERE qt.doctor_id = ? AND qt.token_date = ? AND qt.status = 'IN_CONSULTATION'
       AND c.ended_at IS NULL
     ORDER BY c.started_at DESC LIMIT 1`,
    [token.doctor_id, token.token_date],
  );
  const currentConsultationSeconds = ['WAITING', 'APPROACHING'].includes(token.status) && activeConsultation
    ? Math.max(0, (Date.now() - new Date(activeConsultation.started_at).getTime()) / 1000)
    : 0;
  const orderedQueue = priorityService.orderQueue(queue, settings);
  const estimate = estimateWaitMinutes({
    patientsAhead: countPatientsAhead(token, orderedQueue, true),
    doctorDurationsSeconds: durationRows.map((row) => row.duration_seconds),
    departmentDurationsSeconds: departmentDurationRows.map((row) => row.duration_seconds),
    fallbackMinutes: settings?.fallback_duration_minutes || 10,
    currentConsultationSeconds,
    queuePaused: Boolean(token.queue_paused),
  });
  const [[serving]] = await pool.execute(
    `SELECT token_number FROM queue_tokens
     WHERE doctor_id = ? AND token_date = ? AND status IN ('CALLED', 'IN_CONSULTATION')
     ORDER BY CASE status WHEN 'IN_CONSULTATION' THEN 0 ELSE 1 END, called_at DESC LIMIT 1`,
    [token.doctor_id, token.token_date],
  );

  return {
    id: token.id,
    token_number: token.token_number,
    doctor_id: token.doctor_id,
    doctor_name: token.doctor_name,
    department_id: token.department_id,
    department_name: token.department_name,
    status: token.status,
    status_label: statusNames[token.status],
    current_serving_token: serving?.token_number ?? null,
    patients_ahead: countPatientsAhead(token, orderedQueue, true),
    estimated_wait: estimate,
    queue_paused: Boolean(token.queue_paused),
    doctor_available: Boolean(token.is_available),
    presence_status: token.presence_status,
    presence_updated_at: token.presence_updated_at,
    created_at: token.created_at,
  };
}

async function getQueue(doctorId) {
  const [doctors] = await pool.execute(
    `SELECT d.id, d.user_id, d.queue_paused, u.name AS doctor_name
     FROM doctors d JOIN users u ON u.id = d.user_id WHERE d.id = ? LIMIT 1`,
    [doctorId],
  );
  if (!doctors[0]) throw ApiError.notFound('Doctor not found');
  const [rows] = await pool.execute(
    `SELECT qt.id, qt.token_number, qt.status, qt.priority, qt.priority_category,
            qt.created_at, qt.queue_order_at, qt.called_at, qt.presence_status,
            qt.checked_in_at, qt.absent_at, qt.recall_count, p.full_name
     FROM queue_tokens qt JOIN patients p ON p.id = qt.patient_id
     WHERE qt.doctor_id = ? AND qt.token_date = CURDATE()
     ORDER BY qt.priority DESC, qt.queue_order_at ASC, qt.id ASC`,
    [doctorId],
  );
  const [[settings]] = await pool.execute(
    `SELECT priority_fairness_interval, priority_escalation_minutes
     FROM queue_settings WHERE doctor_id = ? LIMIT 1`,
    [doctorId],
  );
  return {
    doctor: { id: doctors[0].id, name: doctors[0].doctor_name, queue_paused: Boolean(doctors[0].queue_paused) },
    tokens: priorityService.orderQueue(rows, settings),
  };
}

async function findDoctorForUser(user, requestedDoctorId) {
  const doctorId = requestedDoctorId ? Number(requestedDoctorId) : null;
  if (!doctorId) throw ApiError.badRequest('doctor_id is required');
  const query = user.role === 'doctor'
    ? 'SELECT id FROM doctors WHERE id = ? AND user_id = ? LIMIT 1'
    : 'SELECT id FROM doctors WHERE id = ? LIMIT 1';
  const params = user.role === 'doctor' ? [doctorId, user.id] : [doctorId];
  const [rows] = await pool.execute(query, params);
  if (!rows[0]) throw ApiError.forbidden('You are not assigned to this doctor queue');
  return rows[0].id;
}

async function callNext(doctorId, actor) {
  const tokenId = await withTransaction(async (connection) => {
    const [doctors] = await connection.execute(
      'SELECT id, user_id, queue_paused FROM doctors WHERE id = ? LIMIT 1 FOR UPDATE',
      [doctorId],
    );
    const doctor = doctors[0];
    if (!doctor) throw ApiError.notFound('Doctor not found');
    if (actor.role === 'doctor' && Number(doctor.user_id) !== Number(actor.id)) {
      throw ApiError.forbidden('You are not assigned to this doctor queue');
    }
    if (doctor.queue_paused) throw ApiError.conflict('The queue is paused');

    const [active] = await connection.execute(
      `SELECT id FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('CALLED','IN_CONSULTATION')
       LIMIT 1`,
      [doctorId],
    );
    if (active[0]) throw ApiError.conflict('Complete or skip the active patient before calling another');
    const [settingsRows] = await connection.execute(
      'SELECT mandatory_check_in FROM queue_settings WHERE doctor_id = ? LIMIT 1',
      [doctorId],
    );

    const [next] = await connection.execute(
      `SELECT id, status, presence_status FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING','APPROACHING')
       ORDER BY priority DESC, queue_order_at ASC, id ASC LIMIT 1 FOR UPDATE`,
      [doctorId],
    );
    if (!next[0]) throw ApiError.conflict('There are no waiting patients');
    validateQueueTransition(next[0].status, 'call');
    if (settingsRows[0]?.mandatory_check_in !== 0 && next[0].presence_status !== 'PRESENT') {
      throw ApiError.conflict('This patient has not checked in');
    }
    await connection.execute(
      `UPDATE queue_tokens
       SET status = 'CALLED', called_at = NOW(), presence_status = 'CALLED',
           presence_updated_at = NOW() WHERE id = ?`,
      [next[0].id],
    );
    await connection.execute(
      `INSERT INTO presence_logs
       (token_id, old_status, new_status, changed_by, reason)
       VALUES (?, ?, 'CALLED', ?, 'Patient called')`,
      [next[0].id, next[0].presence_status, actor.id],
    );
    await connection.execute(
      `INSERT INTO queue_audit_logs
       (token_id, action, old_status, new_status, changed_by, reason)
       VALUES (?, 'CALLED', ?, 'CALLED', ?, 'Patient called')`,
      [next[0].id, next[0].status, actor.id],
    );
    await notificationService.createNotification({
      tokenId: next[0].id,
      type: 'called',
      message: 'Your token has been called. Please proceed to the consultation area.',
      dedupeKey: `called:${next[0].id}`,
      connection,
    });
    return next[0].id;
  });
  const status = await getPatientStatusForId(tokenId);
  notifyQueueChanged(doctorId).catch((error) => console.error('Queue refresh failed:', error));
  return status;
}

async function mutateToken(tokenId, actor, action, notes, reason = null) {
  const result = await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      `SELECT qt.*, d.user_id FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id WHERE qt.id = ? LIMIT 1 FOR UPDATE`,
      [tokenId],
    );
    const token = rows[0];
    if (!token) throw ApiError.notFound('Queue token not found');
    if (actor.role === 'doctor' && Number(token.user_id) !== Number(actor.id)) {
      throw ApiError.forbidden('This queue token belongs to another doctor');
    }

    validateQueueTransition(token.status, action);
    if (action === 'start') {
      await connection.execute(
        `UPDATE queue_tokens
         SET status = 'IN_CONSULTATION', presence_status = 'IN_CONSULTATION',
             presence_updated_at = NOW() WHERE id = ?`,
        [token.id],
      );
      await connection.execute(
        'INSERT INTO consultations (token_id, doctor_id, started_at) VALUES (?, ?, NOW())',
        [token.id, token.doctor_id],
      );
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, ?, 'IN_CONSULTATION', ?, 'Consultation started')`,
        [token.id, token.presence_status, actor.id],
      );
    } else if (action === 'complete') {
      await connection.execute(
        `UPDATE queue_tokens
         SET status = 'COMPLETED', presence_status = 'COMPLETED',
             presence_updated_at = NOW() WHERE id = ?`,
        [token.id],
      );
      const [updated] = await connection.execute(
        `UPDATE consultations
         SET ended_at = NOW(), duration_seconds = GREATEST(1, TIMESTAMPDIFF(SECOND, started_at, NOW())), notes = ?
         WHERE token_id = ? AND ended_at IS NULL`,
        [notes || null, token.id],
      );
      if (!updated.affectedRows) throw ApiError.conflict('No active consultation was found for this token');
      await notificationService.createNotification({
        tokenId: token.id,
        type: 'completed',
        message: 'Your consultation is completed.',
        dedupeKey: `completed:${token.id}`,
        connection,
      });
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, ?, 'COMPLETED', ?, 'Consultation completed')`,
        [token.id, token.presence_status, actor.id],
      );
    } else if (action === 'skip') {
      await connection.execute(
        `UPDATE queue_tokens
         SET status = 'SKIPPED', presence_status = 'ABSENT', absent_at = NOW(),
             presence_updated_at = NOW(), no_show_reason = ? WHERE id = ?`,
        [reason || 'Skipped by authorized staff', token.id],
      );
      await connection.execute(
        `INSERT INTO no_show_logs (token_id, action, reason, changed_by)
         VALUES (?, 'SKIPPED', ?, ?)`,
        [token.id, reason || 'Skipped by authorized staff', actor.id],
      );
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, ?, 'ABSENT', ?, ?)`,
        [token.id, token.presence_status, actor.id, reason || 'Skipped by authorized staff'],
      );
      await notificationService.createNotification({
        tokenId: token.id,
        type: 'skipped',
        message: 'You were marked skipped. Please contact reception to return to the queue.',
        dedupeKey: `skipped:${token.id}`,
        connection,
      });
    } else if (action === 'recall') {
      const [settings] = await connection.execute(
        'SELECT max_recall_count FROM queue_settings WHERE doctor_id = ? LIMIT 1',
        [token.doctor_id],
      );
      if (token.recall_count >= (settings[0]?.max_recall_count || 2)) {
        throw ApiError.conflict('The configured recall limit has been reached');
      }
      await connection.execute(
        `UPDATE queue_tokens
         SET status = 'WAITING', queue_order_at = NOW(), approaching_notified_at = NULL,
             recall_count = recall_count + 1, presence_status = 'PRESENT',
             presence_updated_at = NOW() WHERE id = ?`,
        [token.id],
      );
      await connection.execute(
        `INSERT INTO no_show_logs (token_id, action, reason, changed_by)
         VALUES (?, 'RECALLED', ?, ?)`,
        [token.id, reason || 'Recalled by authorized staff', actor.id],
      );
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, ?, 'PRESENT', ?, ?)`,
        [token.id, token.presence_status, actor.id, reason || 'Recalled by authorized staff'],
      );
      await notificationService.createNotification({
        tokenId: token.id,
        type: 'recalled',
        message: 'You have been returned to the waiting queue. Please remain nearby.',
        dedupeKey: `recalled:${token.id}:${token.recall_count + 1}`,
        connection,
      });
    } else if (action === 'cancel') {
      await connection.execute(
        `UPDATE queue_tokens
         SET status = 'CANCELLED', presence_status = 'ABSENT', absent_at = NOW(),
             presence_updated_at = NOW() WHERE id = ?`,
        [token.id],
      );
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, ?, 'ABSENT', ?, ?)`,
        [token.id, token.presence_status, actor.id, reason || 'Cancelled by authorized staff'],
      );
      await connection.execute(
        `INSERT INTO no_show_logs (token_id, action, reason, changed_by)
         VALUES (?, 'CANCELLED', ?, ?)`,
        [token.id, reason || 'Cancelled by authorized staff', actor.id],
      );
    } else {
      throw ApiError.badRequest('Unsupported queue action');
    }
    await connection.execute(
      `INSERT INTO queue_audit_logs
       (token_id, action, old_status, new_status, changed_by, reason)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [token.id, action.toUpperCase(), token.status,
        action === 'complete' ? 'COMPLETED' : action === 'start' ? 'IN_CONSULTATION'
          : action === 'skip' ? 'SKIPPED' : action === 'recall' ? 'WAITING' : 'CANCELLED',
        actor.id, reason || notes || null],
    );
    return { doctorId: token.doctor_id, tokenId: token.id };
  });

  const status = await getPatientStatusForId(result.tokenId);
  notifyQueueChanged(result.doctorId).catch((error) => console.error('Queue refresh failed:', error));
  return status;
}

async function getPatientStatusForId(tokenId) {
  const [rows] = await pool.execute('SELECT qr_secret FROM queue_tokens WHERE id = ?', [tokenId]);
  return getPatientStatus(rows[0].qr_secret);
}

async function setPriority(tokenId, category, reason, actor) {
  const result = await withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id, doctor_id, priority, priority_category, status FROM queue_tokens WHERE id = ? LIMIT 1 FOR UPDATE',
      [tokenId],
    );
    const token = rows[0];
    if (!token) throw ApiError.notFound('Queue token not found');
    if (!['WAITING', 'APPROACHING'].includes(token.status)) {
      throw ApiError.conflict('Priority can only be changed before a patient is called');
    }
    const oldPriority = Number(token.priority);
    const newPriority = category ? 1 : 0;
    await connection.execute(
      'UPDATE queue_tokens SET priority = ?, priority_category = ? WHERE id = ?',
      [newPriority, category || null, token.id],
    );
    await connection.execute(
      `INSERT INTO priority_audit_logs
       (token_id, changed_by, old_priority, new_priority, old_category, new_category, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [token.id, actor.id, oldPriority, newPriority, token.priority_category, category || null, reason || null],
    );
    return { doctorId: token.doctor_id, tokenId: token.id };
  });
  const status = await getPatientStatusForId(result.tokenId);
  notifyQueueChanged(result.doctorId).catch((error) => console.error('Queue refresh failed:', error));
  return status;
}

async function setQueuePaused(doctorId, paused, actor) {
  const [rows] = await pool.execute('SELECT id, user_id FROM doctors WHERE id = ? LIMIT 1', [doctorId]);
  if (!rows[0]) throw ApiError.notFound('Doctor not found');
  if (actor.role === 'doctor' && Number(rows[0].user_id) !== Number(actor.id)) {
    throw ApiError.forbidden('You are not assigned to this doctor queue');
  }
  await pool.execute('UPDATE doctors SET queue_paused = ? WHERE id = ?', [paused ? 1 : 0, doctorId]);
  notifyQueueChanged(doctorId).catch((error) => console.error('Queue refresh failed:', error));
  return { doctor_id: doctorId, queue_paused: paused };
}

async function notifyQueueChanged(doctorId) {
  const [tokens] = await pool.execute(
    `SELECT qt.id, qt.token_number, qt.qr_secret, qt.status, qt.priority,
            qt.queue_order_at AS created_at, qt.approaching_notified_at
     FROM queue_tokens qt WHERE qt.doctor_id = ? AND qt.token_date = CURDATE()
     ORDER BY qt.priority DESC, qt.queue_order_at ASC, qt.id ASC`,
    [doctorId],
  );
  const queue = tokens.filter((token) => ACTIVE_STATUSES.includes(token.status));
  const [[settings]] = await pool.execute(
    `SELECT priority_fairness_interval, priority_escalation_minutes
     FROM queue_settings WHERE doctor_id = ? LIMIT 1`,
    [doctorId],
  );
  const orderedQueue = priorityService.orderQueue(queue, settings);
  for (const token of queue) {
    if (token.status !== 'WAITING' || countPatientsAhead(token, orderedQueue, true) > 3) continue;
    const marked = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        'SELECT status FROM queue_tokens WHERE id = ? LIMIT 1 FOR UPDATE',
        [token.id],
      );
      if (!rows[0] || rows[0].status !== 'WAITING') return false;
      validateQueueTransition(rows[0].status, 'approach');
      const [updated] = await connection.execute(
        `UPDATE queue_tokens
         SET status = 'APPROACHING', approaching_notified_at = NOW()
         WHERE id = ? AND status = 'WAITING' AND approaching_notified_at IS NULL`,
        [token.id],
      );
      if (!updated.affectedRows) return false;
      await notificationService.createNotification({
        tokenId: token.id,
        type: 'approaching',
        message: 'Approximately three patients remain ahead. Please stay nearby.',
        dedupeKey: `approaching:${token.id}`,
        connection,
      });
      return true;
    });
    if (!marked) continue;
    token.status = 'APPROACHING';
  }
  const currentToken = orderedQueue.find((token) => ['CALLED', 'IN_CONSULTATION'].includes(token.status));
  const display = {
    current_token: currentToken?.token_number ?? null,
    next_tokens: orderedQueue.filter((token) =>
      token.id !== currentToken?.id && ['APPROACHING', 'WAITING'].includes(token.status))
      .slice(0, 5)
      .map(({ token_number, status }) => ({ token_number, status })),
  };
  emitQueueChanged(doctorId, { tokens, display });
}

async function expireRecalledTokens() {
  const [candidates] = await pool.execute(
    `SELECT qt.id
     FROM queue_tokens qt
     LEFT JOIN queue_settings qs ON qs.doctor_id = qt.doctor_id
     JOIN notifications n ON n.token_id = qt.id AND n.type = 'recalled'
     WHERE qt.status = 'WAITING'
       AND n.id = (SELECT MAX(recalled.id) FROM notifications recalled
                   WHERE recalled.token_id = qt.id AND recalled.type = 'recalled')
       AND TIMESTAMPDIFF(MINUTE, n.created_at, NOW()) >= COALESCE(qs.recall_wait_minutes, 5)
     ORDER BY n.created_at
     LIMIT 100`,
  );
  const changedDoctors = new Set();
  for (const candidate of candidates) {
    const doctorId = await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT id, doctor_id, status FROM queue_tokens
         WHERE id = ? AND status = 'WAITING' LIMIT 1 FOR UPDATE`,
        [candidate.id],
      );
      if (!rows[0]) return null;
      validateQueueTransition(rows[0].status, 'expire');
      await connection.execute("UPDATE queue_tokens SET status = 'SKIPPED' WHERE id = ?", [candidate.id]);
      await connection.execute(
        `INSERT INTO notifications (token_id, type, message)
         VALUES (?, 'skipped', 'Your recall wait period ended. Please contact reception if you still need assistance.')`,
        [candidate.id],
      );
      return rows[0].doctor_id;
    });
    if (doctorId) changedDoctors.add(doctorId);
  }

  for (const doctorId of changedDoctors) await notifyQueueChanged(doctorId);
  return candidates.length;
}

async function expireGracePeriods() {
  const [candidates] = await pool.execute(
    `SELECT qt.id
     FROM queue_tokens qt
     JOIN queue_settings qs ON qs.doctor_id = qt.doctor_id
     WHERE qt.status = 'CALLED'
       AND qt.presence_status = 'CALLED'
       AND qt.called_at IS NOT NULL
       AND TIMESTAMPDIFF(MINUTE, qt.called_at, NOW()) >= qs.grace_period_minutes
     LIMIT 100`,
  );
  for (const candidate of candidates) {
    await withTransaction(async (connection) => {
      const [rows] = await connection.execute(
        `SELECT id, presence_status FROM queue_tokens
         WHERE id = ? AND status = 'CALLED' AND presence_status = 'CALLED'
         LIMIT 1 FOR UPDATE`,
        [candidate.id],
      );
      if (!rows[0]) return;
      await connection.execute(
        `UPDATE queue_tokens
         SET presence_status = 'ABSENT', absent_at = NOW(), presence_updated_at = NOW()
         WHERE id = ?`,
        [candidate.id],
      );
      await connection.execute(
        `INSERT INTO presence_logs
         (token_id, old_status, new_status, changed_by, reason)
         VALUES (?, 'CALLED', 'ABSENT', NULL, 'Configured grace period expired')`,
        [candidate.id],
      );
      await connection.execute(
        `INSERT INTO no_show_logs (token_id, action, reason, changed_by)
         VALUES (?, 'ABSENT', 'Configured grace period expired', NULL)`,
        [candidate.id],
      );
    });
    await notificationService.createNotification({
      tokenId: candidate.id,
      type: 'presence',
      message: 'Your grace period ended. Please contact reception if you are still present.',
      dedupeKey: `grace-expired:${candidate.id}`,
    });
  }
  return candidates.length;
}

async function getPublicDisplay(doctorId) {
  const [doctorRows] = await pool.execute(
    `SELECT d.id, d.queue_paused, u.name AS doctor_name
     FROM doctors d JOIN users u ON u.id = d.user_id WHERE d.id = ? LIMIT 1`,
    [doctorId],
  );
  if (!doctorRows[0]) throw ApiError.notFound('Doctor not found');
  const [rows] = await pool.execute(
    `SELECT token_number, status FROM queue_tokens
     WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING','APPROACHING','CALLED','IN_CONSULTATION')
     ORDER BY priority DESC, queue_order_at ASC, id ASC`,
    [doctorId],
  );
  const [[settings]] = await pool.execute(
    `SELECT priority_fairness_interval, priority_escalation_minutes
     FROM queue_settings WHERE doctor_id = ? LIMIT 1`,
    [doctorId],
  );
  const orderedRows = priorityService.orderQueue(rows, settings);
  const currentToken = orderedRows.find((row) => ['CALLED', 'IN_CONSULTATION'].includes(row.status));
  return {
    doctor_name: doctorRows[0].doctor_name,
    queue_paused: Boolean(doctorRows[0].queue_paused),
    current_token: currentToken?.token_number ?? null,
    next_tokens: orderedRows.filter((row) =>
      row.token_number !== currentToken?.token_number && ['APPROACHING', 'WAITING'].includes(row.status))
      .slice(0, 5)
      .map(({ token_number, status }) => ({ token_number, status })),
  };
}

module.exports = {
  createToken,
  getPatientStatus,
  getQueue,
  findDoctorForUser,
  callNext,
  mutateToken,
  setPriority,
  setQueuePaused,
  expireRecalledTokens,
  expireGracePeriods,
  getPublicDisplay,
  notifyQueueChanged,
  isRetryableTransactionError,
  validateQueueTransition,
  withTransaction,
};
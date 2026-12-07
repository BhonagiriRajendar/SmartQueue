const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const { createTrackingSecret } = require('../utils/crypto');
const { createQrDataUrl, trackingUrl } = require('./qrService');
const { countPatientsAhead, estimateWaitMinutes, ACTIVE_STATUSES } = require('./estimateService');
const { emitQueueChanged } = require('./realtimeService');

const statusNames = {
  WAITING: 'Waiting',
  APPROACHING: 'Approaching',
  CALLED: 'Called',
  IN_CONSULTATION: 'In consultation',
  COMPLETED: 'Completed',
  SKIPPED: 'Skipped',
  CANCELLED: 'Cancelled',
};

async function withTransaction(work) {
  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();
    const result = await work(connection);
    await connection.commit();
    return result;
  } catch (error) {
    await connection.rollback();
    throw error;
  } finally {
    connection.release();
  }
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
  notifyQueueChanged(created.doctor_id).catch((error) => console.error('Queue refresh failed:', error));
  return { ...status, qr_data_url: qrDataUrl, tracking_url: trackingUrl(secret) };
}

async function getPatientStatus(secret) {
  const [tokens] = await pool.execute(
    `SELECT qt.id, qt.token_number, qt.qr_secret, qt.doctor_id, qt.department_id, qt.token_date,
            qt.status, qt.priority, qt.created_at, qt.called_at, d.queue_paused,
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
    'SELECT fallback_duration_minutes FROM queue_settings WHERE doctor_id = ? LIMIT 1',
    [token.doctor_id],
  );
  const [durationRows] = await pool.execute(
    `SELECT duration_seconds FROM consultations
     WHERE doctor_id = ? AND ended_at IS NOT NULL AND duration_seconds > 0
     ORDER BY ended_at DESC LIMIT 10`,
    [token.doctor_id],
  );
  const estimate = estimateWaitMinutes({
    patientsAhead,
    durationsSeconds: durationRows.map((row) => row.duration_seconds),
    fallbackMinutes: settings?.fallback_duration_minutes || 10,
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
    patients_ahead: patientsAhead,
    estimated_wait: estimate,
    queue_paused: Boolean(token.queue_paused),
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
            qt.created_at, qt.queue_order_at, qt.called_at, p.full_name
     FROM queue_tokens qt JOIN patients p ON p.id = qt.patient_id
     WHERE qt.doctor_id = ? AND qt.token_date = CURDATE()
     ORDER BY qt.priority DESC, qt.queue_order_at ASC, qt.id ASC`,
    [doctorId],
  );
  return {
    doctor: { id: doctors[0].id, name: doctors[0].doctor_name, queue_paused: Boolean(doctors[0].queue_paused) },
    tokens: rows,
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

    const [next] = await connection.execute(
      `SELECT id FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING','APPROACHING')
       ORDER BY priority DESC, queue_order_at ASC, id ASC LIMIT 1 FOR UPDATE`,
      [doctorId],
    );
    if (!next[0]) throw ApiError.conflict('There are no waiting patients');
    await connection.execute(
      "UPDATE queue_tokens SET status = 'CALLED', called_at = NOW() WHERE id = ?",
      [next[0].id],
    );
    await connection.execute(
      `INSERT INTO notifications (token_id, type, message)
       VALUES (?, 'called', 'Your turn has been called. Please proceed to the consultation room.')`,
      [next[0].id],
    );
    return next[0].id;
  });
  const status = await getPatientStatusForId(tokenId);
  notifyQueueChanged(doctorId).catch((error) => console.error('Queue refresh failed:', error));
  return status;
}

async function mutateToken(tokenId, actor, action, notes) {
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

    if (action === 'start') {
      if (token.status !== 'CALLED') throw ApiError.conflict('Only a called token can start consultation');
      await connection.execute("UPDATE queue_tokens SET status = 'IN_CONSULTATION' WHERE id = ?", [token.id]);
      await connection.execute(
        'INSERT INTO consultations (token_id, doctor_id, started_at) VALUES (?, ?, NOW())',
        [token.id, token.doctor_id],
      );
    } else if (action === 'complete') {
      if (token.status !== 'IN_CONSULTATION') throw ApiError.conflict('Token is not in consultation');
      await connection.execute("UPDATE queue_tokens SET status = 'COMPLETED' WHERE id = ?", [token.id]);
      const [updated] = await connection.execute(
        `UPDATE consultations
         SET ended_at = NOW(), duration_seconds = GREATEST(1, TIMESTAMPDIFF(SECOND, started_at, NOW())), notes = ?
         WHERE token_id = ? AND ended_at IS NULL`,
        [notes || null, token.id],
      );
      if (!updated.affectedRows) throw ApiError.conflict('No active consultation was found for this token');
    } else if (action === 'skip') {
      if (!['CALLED', 'APPROACHING'].includes(token.status)) {
        throw ApiError.conflict('Only a called or approaching token can be skipped');
      }
      await connection.execute("UPDATE queue_tokens SET status = 'SKIPPED' WHERE id = ?", [token.id]);
      await connection.execute(
        `INSERT INTO notifications (token_id, type, message)
         VALUES (?, 'skipped', 'You were marked skipped after being called. Please contact reception to return to the queue.')`,
        [token.id],
      );
    } else if (action === 'recall') {
      if (token.status !== 'SKIPPED') throw ApiError.conflict('Only skipped tokens can be recalled');
      await connection.execute(
        "UPDATE queue_tokens SET status = 'WAITING', queue_order_at = NOW(), approaching_notified_at = NULL WHERE id = ?",
        [token.id],
      );
      await connection.execute(
        `INSERT INTO notifications (token_id, type, message)
         VALUES (?, 'recalled', 'You have been returned to the waiting queue. Please remain nearby.')`,
        [token.id],
      );
    } else if (action === 'cancel') {
      if (!['WAITING', 'APPROACHING', 'SKIPPED'].includes(token.status)) {
        throw ApiError.conflict('This token cannot be cancelled in its current state');
      }
      await connection.execute("UPDATE queue_tokens SET status = 'CANCELLED' WHERE id = ?", [token.id]);
    } else {
      throw ApiError.badRequest('Unsupported queue action');
    }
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
  for (const token of queue) {
    if (token.status !== 'WAITING' || countPatientsAhead(token, queue) > 3) continue;
    const [marked] = await pool.execute(
      `UPDATE queue_tokens
       SET status = 'APPROACHING', approaching_notified_at = NOW()
       WHERE id = ? AND status = 'WAITING' AND approaching_notified_at IS NULL`,
      [token.id],
    );
    if (!marked.affectedRows) continue;
    token.status = 'APPROACHING';
    await pool.execute(
      `INSERT INTO notifications (token_id, type, message)
       VALUES (?, 'approaching', 'Approximately three patients remain ahead. Please stay nearby.')`,
      [token.id],
    );
  }
  const currentToken = queue.find((token) => ['CALLED', 'IN_CONSULTATION'].includes(token.status));
  const display = {
    current_token: currentToken?.token_number ?? null,
    next_tokens: queue.filter((token) =>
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
        `SELECT id, doctor_id FROM queue_tokens
         WHERE id = ? AND status = 'WAITING' LIMIT 1 FOR UPDATE`,
        [candidate.id],
      );
      if (!rows[0]) return null;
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
  const currentToken = rows.find((row) => ['CALLED', 'IN_CONSULTATION'].includes(row.status));
  return {
    doctor_name: doctorRows[0].doctor_name,
    queue_paused: Boolean(doctorRows[0].queue_paused),
    current_token: currentToken?.token_number ?? null,
    next_tokens: rows.filter((row) =>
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
  getPublicDisplay,
};
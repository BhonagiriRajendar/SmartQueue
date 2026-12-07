const pool = require('../config/db');
const { success, created, notFound, forbidden, badRequest } = require('../utils/responseHelper');
const logger = require('../utils/logger');
const {
  getNextTokenNumber,
  getQueuePosition,
  getDoctorQueue,
  getTokenStatus,
  getNextWaitingToken,
  updateTokenStatus,
  getWaitingRoomDisplay: getDisplayData,
} = require('../services/queueService');
const { generateQRSecret, generateQRDataUrl, generateQRSvg } = require('../services/qrService');
const {
  createNotification,
  notifyApproaching,
  notifyCalled,
  notifyDelayed,
} = require('../services/notificationService');
const { estimateWaitTime } = require('../services/waitTimeService');
const { getIO } = require('../config/socket');
const {
  broadcastQueueUpdate,
  emitTokenStatusUpdate,
  emitQueuePaused,
} = require('../sockets/queueSocket');

/**
 * Helper to safely broadcast queue update via Socket.IO
 */
async function safeBroadcast(doctorId) {
  try {
    const io = getIO();
    await broadcastQueueUpdate(io, doctorId);
  } catch (err) {
    logger.warn(`Failed to broadcast queue update for doctor ${doctorId}: ${err.message}`);
  }
}

/**
 * Helper to safely emit token status update via Socket.IO
 */
function safeEmitTokenStatus(qrSecret, data) {
  try {
    const io = getIO();
    emitTokenStatusUpdate(io, qrSecret, data);
  } catch (err) {
    logger.warn(`Failed to emit token status update for secret ${qrSecret}: ${err.message}`);
  }
}

/**
 * Helper to safely emit queue pause event via Socket.IO
 */
function safeEmitQueuePaused(doctorId, paused) {
  try {
    const io = getIO();
    emitQueuePaused(io, doctorId, paused);
  } catch (err) {
    logger.warn(`Failed to emit queue pause event for doctor ${doctorId}: ${err.message}`);
  }
}

/**
 * 1. createToken
 * POST /api/queue/token
 * Body: { patient_id, doctor_id, department_id, priority?, priority_category? }
 */
async function createToken(req, res, next) {
  const { patient_id, doctor_id, department_id } = req.body;

  if (!patient_id || !doctor_id || !department_id) {
    return badRequest(res, 'patient_id, doctor_id, and department_id are required');
  }

  try {
    // 1. Verify patient exists
    const [patientRows] = await pool.query(
      `SELECT id, full_name, age, gender, contact_number FROM patients WHERE id = ?`,
      [patient_id]
    );
    if (!patientRows.length) {
      return notFound(res, 'Patient not found');
    }
    const patient = patientRows[0];

    // 2. Verify doctor exists and is_available=true
    const [doctorRows] = await pool.query(
      `SELECT d.id, d.is_available, d.queue_paused, u.name AS doctor_name
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctor_id]
    );
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];
    if (!doctor.is_available) {
      return badRequest(res, 'Doctor is currently not available');
    }

    // 3. Check max_tokens_per_day limit from queue_settings
    const [settingRows] = await pool.query(
      `SELECT max_tokens_per_day FROM queue_settings WHERE doctor_id = ?`,
      [doctor_id]
    );
    const maxTokens = settingRows.length ? settingRows[0].max_tokens_per_day : 50;

    const [todayCountRows] = await pool.query(
      `SELECT COUNT(*) AS total FROM queue_tokens WHERE doctor_id = ? AND token_date = CURDATE()`,
      [doctor_id]
    );
    const currentTotal = parseInt(todayCountRows[0].total, 10);
    if (currentTotal >= maxTokens) {
      return badRequest(res, `Daily token limit (${maxTokens}) reached for this doctor`);
    }

    // 4. Check no active token exists for same patient+doctor today (prevent duplicates)
    const [existingTokens] = await pool.query(
      `SELECT id, token_number, status FROM queue_tokens
       WHERE patient_id = ? AND doctor_id = ? AND token_date = CURDATE()
         AND status IN ('WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION')`,
      [patient_id, doctor_id]
    );
    if (existingTokens.length > 0) {
      const active = existingTokens[0];
      return badRequest(
        res,
        `Patient already has an active token (#${active.token_number}) with status '${active.status}' for this doctor today`
      );
    }

    // 5. Determine priority
    let priority = 0;
    let priorityCategory = null;
    if (req.body.priority !== undefined) {
      priority = parseInt(req.body.priority, 10) ? 1 : 0;
      priorityCategory = req.body.priority_category || null;
    } else if (patient.age >= 60) {
      priority = 1;
      priorityCategory = 'senior_citizen';
    }

    // MySQL transaction for token generation
    const connection = await pool.getConnection();
    let tokenId;
    let tokenNumber;
    let qrSecret;

    try {
      await connection.beginTransaction();

      tokenNumber = await getNextTokenNumber(connection, doctor_id);
      qrSecret = generateQRSecret();
      const today = new Date().toISOString().split('T')[0];

      const [insertResult] = await connection.query(
        `INSERT INTO queue_tokens
         (token_number, qr_secret, patient_id, doctor_id, department_id, status, priority, priority_category, token_date)
         VALUES (?, ?, ?, ?, ?, 'WAITING', ?, ?, ?)`,
        [tokenNumber, qrSecret, patient_id, doctor_id, department_id, priority, priorityCategory, today]
      );
      tokenId = insertResult.insertId;

      await connection.commit();
    } catch (txErr) {
      await connection.rollback();
      throw txErr;
    } finally {
      connection.release();
    }

    // 6. Generate QR data URL
    const qrDataUrl = await generateQRDataUrl(qrSecret);

    // 7. Check if any WAITING tokens now have patientsAhead <= 3 and send approaching notification
    try {
      const [waitingTokens] = await pool.query(
        `SELECT id, qr_secret FROM queue_tokens
         WHERE doctor_id = ? AND token_date = CURDATE() AND status = 'WAITING'
         ORDER BY priority DESC, created_at ASC`,
        [doctor_id]
      );

      for (const t of waitingTokens) {
        const position = await getQueuePosition(t.id);
        const patientsAhead = Math.max(0, position - 1);
        if (patientsAhead <= 3) {
          await notifyApproaching(t.id, t.qr_secret, patientsAhead);
        }
      }
    } catch (notifErr) {
      logger.warn(`Approaching notification check failed: ${notifErr.message}`);
    }

    // 8. Broadcast queue update
    await safeBroadcast(doctor_id);

    // 9. Return full token info
    const tokenStatus = await getTokenStatus(qrSecret);

    return created(
      res,
      {
        ...tokenStatus,
        tokenId,
        token_id: tokenId,
        token_number: tokenNumber,
        qr_secret: qrSecret,
        qr_data_url: qrDataUrl,
      },
      'Token generated successfully'
    );
  } catch (err) {
    logger.error(`createToken error: ${err.message}`);
    return next(err);
  }
}

/**
 * 2. getTokenByQRSecret
 * GET /api/queue/token/:qrSecret
 * Public endpoint (no auth required)
 */
async function getTokenByQRSecret(req, res, next) {
  const { qrSecret } = req.params;

  if (!qrSecret) {
    return badRequest(res, 'QR secret is required');
  }

  try {
    const tokenStatus = await getTokenStatus(qrSecret);
    if (!tokenStatus) {
      return notFound(res, 'Token not found or invalid QR code');
    }

    // Return unread notifications for this token
    const [notifications] = await pool.query(
      `SELECT id, type, message, is_read, created_at
       FROM notifications
       WHERE token_id = ?
       ORDER BY created_at DESC`,
      [tokenStatus.tokenId]
    );

    return success(
      res,
      {
        ...tokenStatus,
        notifications,
      },
      'Token status retrieved successfully'
    );
  } catch (err) {
    logger.error(`getTokenByQRSecret error: ${err.message}`);
    return next(err);
  }
}

/**
 * 3. lookupByTokenNumber
 * GET /api/queue/token/lookup/:tokenNumber?doctor_id=X
 * Staff endpoint
 */
async function lookupByTokenNumber(req, res, next) {
  const tokenNumber = parseInt(req.params.tokenNumber, 10);
  const doctorId = req.query.doctor_id ? parseInt(req.query.doctor_id, 10) : null;

  if (isNaN(tokenNumber)) {
    return badRequest(res, 'Valid token number is required');
  }

  try {
    let sql = `
      SELECT
        qt.id,
        qt.token_number,
        qt.qr_secret,
        qt.patient_id,
        qt.doctor_id,
        qt.department_id,
        qt.status,
        qt.priority,
        qt.priority_category,
        qt.token_date,
        qt.called_at,
        qt.created_at,
        p.full_name AS patient_name,
        p.age,
        p.gender,
        p.contact_number,
        u.name AS doctor_name,
        dept.name AS department_name
      FROM queue_tokens qt
      JOIN patients p ON p.id = qt.patient_id
      JOIN doctors d ON d.id = qt.doctor_id
      JOIN users u ON u.id = d.user_id
      JOIN departments dept ON dept.id = qt.department_id
      WHERE qt.token_number = ? AND qt.token_date = CURDATE()
    `;
    const params = [tokenNumber];

    if (doctorId) {
      sql += ` AND qt.doctor_id = ?`;
      params.push(doctorId);
    }

    sql += ` ORDER BY qt.created_at DESC LIMIT 1`;

    const [rows] = await pool.query(sql, params);
    if (!rows.length) {
      return notFound(res, `Token #${tokenNumber} not found for today`);
    }

    const token = rows[0];
    const position = await getQueuePosition(token.id);
    const patientsAhead = Math.max(0, position - 1);
    const waitInfo = await estimateWaitTime(token.doctor_id, patientsAhead);

    return success(
      res,
      {
        ...token,
        position,
        patientsAhead,
        estimatedWaitMinutes: waitInfo.estimatedMinutes,
      },
      'Token details retrieved successfully'
    );
  } catch (err) {
    logger.error(`lookupByTokenNumber error: ${err.message}`);
    return next(err);
  }
}

/**
 * 4. callNext
 * POST /api/queue/call-next
 * Body: { doctor_id }
 */
async function callNext(req, res, next) {
  const doctorId = parseInt(req.body.doctor_id, 10);

  if (!doctorId) {
    return badRequest(res, 'doctor_id is required');
  }

  try {
    // Verify doctor exists
    const [doctorRows] = await pool.query(
      `SELECT d.id, d.user_id, d.queue_paused, u.name AS doctor_name
       FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];

    // If caller is doctor role, verify they are calling for themselves
    if (req.user && req.user.role === 'doctor' && doctor.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to call patients for this doctor');
    }

    // Check if queue is paused
    if (doctor.queue_paused) {
      return badRequest(res, 'Queue is currently paused. Please resume the queue before calling patients.');
    }

    // Check no current IN_CONSULTATION token exists
    const [inConsult] = await pool.query(
      `SELECT id, token_number FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status = 'IN_CONSULTATION'
       LIMIT 1`,
      [doctorId]
    );
    if (inConsult.length > 0) {
      return badRequest(
        res,
        `Doctor is currently in consultation with Token #${inConsult[0].token_number}. Please complete or end it before calling the next patient.`
      );
    }

    // Check no current CALLED token exists
    const [calledRows] = await pool.query(
      `SELECT id, token_number FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status = 'CALLED'
       LIMIT 1`,
      [doctorId]
    );
    if (calledRows.length > 0) {
      return badRequest(
        res,
        `Token #${calledRows[0].token_number} is already called. Please start consultation or skip this patient before calling the next one.`
      );
    }

    // Get next WAITING token
    const nextToken = await getNextWaitingToken(doctorId);
    if (!nextToken) {
      return notFound(res, 'No waiting patients found in queue for this doctor');
    }

    // Update status to CALLED
    await pool.query(
      `UPDATE queue_tokens SET status = 'CALLED', called_at = NOW() WHERE id = ?`,
      [nextToken.id]
    );

    // Notify patient
    await notifyCalled(nextToken.id, nextToken.qr_secret, nextToken.token_number, doctor.doctor_name);

    // Real-time broadcasts
    await safeBroadcast(doctorId);
    safeEmitTokenStatus(nextToken.qr_secret, {
      tokenId: nextToken.id,
      tokenNumber: nextToken.token_number,
      status: 'CALLED',
      calledAt: new Date().toISOString(),
      doctorName: doctor.doctor_name,
    });

    return success(
      res,
      {
        tokenId: nextToken.id,
        tokenNumber: nextToken.token_number,
        patientName: nextToken.patient_name,
        status: 'CALLED',
        calledAt: new Date().toISOString(),
      },
      `Token #${nextToken.token_number} called successfully`
    );
  } catch (err) {
    logger.error(`callNext error: ${err.message}`);
    return next(err);
  }
}

/**
 * 5. startConsultation
 * POST /api/queue/start
 * Body: { token_id }
 */
async function startConsultation(req, res, next) {
  const tokenId = parseInt(req.body.token_id, 10);

  if (!tokenId) {
    return badRequest(res, 'token_id is required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT qt.id, qt.token_number, qt.status, qt.doctor_id, qt.qr_secret, d.user_id
       FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Authorize doctor
    if (req.user && req.user.role === 'doctor' && token.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to start consultation for this doctor');
    }

    // Token must be CALLED
    if (token.status !== 'CALLED') {
      return badRequest(
        res,
        `Cannot start consultation. Token #${token.token_number} status is '${token.status}', but must be 'CALLED'.`
      );
    }

    // Check no other token is already IN_CONSULTATION for this doctor
    const [existingConsult] = await pool.query(
      `SELECT id, token_number FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status = 'IN_CONSULTATION' AND id != ?
       LIMIT 1`,
      [token.doctor_id, tokenId]
    );
    if (existingConsult.length > 0) {
      return badRequest(
        res,
        `Another consultation (Token #${existingConsult[0].token_number}) is already in progress.`
      );
    }

    // Update queue_tokens status to IN_CONSULTATION
    await pool.query(
      `UPDATE queue_tokens SET status = 'IN_CONSULTATION' WHERE id = ?`,
      [tokenId]
    );

    // Insert consultation record
    const [consultResult] = await pool.query(
      `INSERT INTO consultations (token_id, doctor_id, started_at) VALUES (?, ?, NOW())`,
      [tokenId, token.doctor_id]
    );

    // Real-time broadcasts
    await safeBroadcast(token.doctor_id);
    safeEmitTokenStatus(token.qr_secret, {
      tokenId: token.id,
      tokenNumber: token.token_number,
      status: 'IN_CONSULTATION',
      startedAt: new Date().toISOString(),
    });

    return success(
      res,
      {
        consultationId: consultResult.insertId,
        tokenId: token.id,
        tokenNumber: token.token_number,
        doctorId: token.doctor_id,
        status: 'IN_CONSULTATION',
        startedAt: new Date().toISOString(),
      },
      `Consultation started for Token #${token.token_number}`
    );
  } catch (err) {
    logger.error(`startConsultation error: ${err.message}`);
    return next(err);
  }
}

/**
 * 6. completeConsultation
 * POST /api/queue/complete
 * Body: { token_id, notes? }
 */
async function completeConsultation(req, res, next) {
  const tokenId = parseInt(req.body.token_id, 10);
  const notes = req.body.notes || null;

  if (!tokenId) {
    return badRequest(res, 'token_id is required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT qt.id, qt.token_number, qt.status, qt.doctor_id, qt.qr_secret, d.user_id
       FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Authorize doctor
    if (req.user && req.user.role === 'doctor' && token.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to complete consultation for this doctor');
    }

    // Token must be IN_CONSULTATION
    if (token.status !== 'IN_CONSULTATION') {
      return badRequest(
        res,
        `Cannot complete consultation. Token #${token.token_number} status is '${token.status}', must be 'IN_CONSULTATION'.`
      );
    }

    // Update status to COMPLETED
    await pool.query(
      `UPDATE queue_tokens SET status = 'COMPLETED' WHERE id = ?`,
      [tokenId]
    );

    // Update consultation record
    await pool.query(
      `UPDATE consultations
       SET ended_at = NOW(),
           duration_seconds = TIMESTAMPDIFF(SECOND, started_at, NOW()),
           notes = COALESCE(?, notes)
       WHERE token_id = ?`,
      [notes, tokenId]
    );

    // Broadcast queue update
    await safeBroadcast(token.doctor_id);
    safeEmitTokenStatus(token.qr_secret, {
      tokenId: token.id,
      tokenNumber: token.token_number,
      status: 'COMPLETED',
      completedAt: new Date().toISOString(),
    });

    // Notify approaching patients who now have <= 3 patients ahead
    try {
      const [waitingTokens] = await pool.query(
        `SELECT id, qr_secret FROM queue_tokens
         WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING', 'APPROACHING')
         ORDER BY priority DESC, created_at ASC`,
        [token.doctor_id]
      );

      for (const t of waitingTokens) {
        const position = await getQueuePosition(t.id);
        const patientsAhead = Math.max(0, position - 1);
        if (patientsAhead <= 3) {
          await notifyApproaching(t.id, t.qr_secret, patientsAhead);
        }
      }
    } catch (notifErr) {
      logger.warn(`Approaching notifications on completion failed: ${notifErr.message}`);
    }

    // Retrieve finished consultation info
    const [consultRows] = await pool.query(
      `SELECT id, token_id, doctor_id, started_at, ended_at, duration_seconds, notes
       FROM consultations WHERE token_id = ?`,
      [tokenId]
    );

    return success(
      res,
      {
        tokenId: token.id,
        tokenNumber: token.token_number,
        status: 'COMPLETED',
        consultation: consultRows[0] || null,
      },
      `Consultation for Token #${token.token_number} completed successfully`
    );
  } catch (err) {
    logger.error(`completeConsultation error: ${err.message}`);
    return next(err);
  }
}

/**
 * 7. skipToken
 * POST /api/queue/skip
 * Body: { token_id }
 */
async function skipToken(req, res, next) {
  const tokenId = parseInt(req.body.token_id, 10);

  if (!tokenId) {
    return badRequest(res, 'token_id is required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT qt.id, qt.token_number, qt.status, qt.doctor_id, qt.qr_secret, d.user_id
       FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Authorize doctor
    if (req.user && req.user.role === 'doctor' && token.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to skip tokens for this doctor');
    }

    // Token must be CALLED, WAITING, or APPROACHING
    if (!['CALLED', 'WAITING', 'APPROACHING'].includes(token.status)) {
      return badRequest(
        res,
        `Cannot skip token with status '${token.status}'. Must be CALLED, WAITING, or APPROACHING.`
      );
    }

    // Update status to SKIPPED
    await pool.query(
      `UPDATE queue_tokens SET status = 'SKIPPED' WHERE id = ?`,
      [tokenId]
    );

    // Create notification for patient
    await createNotification(
      token.id,
      'skipped',
      `Token #${token.token_number} was skipped as you were not present when called. Please consult the reception desk to be recalled.`,
      token.qr_secret
    );

    // Real-time broadcasts
    await safeBroadcast(token.doctor_id);
    safeEmitTokenStatus(token.qr_secret, {
      tokenId: token.id,
      tokenNumber: token.token_number,
      status: 'SKIPPED',
    });

    return success(
      res,
      {
        tokenId: token.id,
        tokenNumber: token.token_number,
        status: 'SKIPPED',
      },
      `Token #${token.token_number} has been skipped`
    );
  } catch (err) {
    logger.error(`skipToken error: ${err.message}`);
    return next(err);
  }
}

/**
 * 8. recallToken
 * POST /api/queue/recall/:tokenId
 */
async function recallToken(req, res, next) {
  const tokenId = parseInt(req.params.tokenId || req.body.token_id, 10);

  if (!tokenId) {
    return badRequest(res, 'tokenId is required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT qt.id, qt.token_number, qt.status, qt.doctor_id, qt.qr_secret, qt.priority, d.user_id
       FROM queue_tokens qt
       JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Token must be SKIPPED
    if (token.status !== 'SKIPPED') {
      return badRequest(
        res,
        `Cannot recall token with status '${token.status}'. Token must be 'SKIPPED' to be recalled.`
      );
    }

    // Reset status to WAITING and set created_at = NOW() so they re-enter at END of their priority group
    await pool.query(
      `UPDATE queue_tokens
       SET status = 'WAITING', created_at = NOW(), called_at = NULL
       WHERE id = ?`,
      [tokenId]
    );

    // Notify patient
    await createNotification(
      token.id,
      'recalled',
      `Token #${token.token_number} has been recalled and added back to the active queue.`,
      token.qr_secret
    );

    // Real-time broadcasts
    await safeBroadcast(token.doctor_id);
    safeEmitTokenStatus(token.qr_secret, {
      tokenId: token.id,
      tokenNumber: token.token_number,
      status: 'WAITING',
    });

    return success(
      res,
      {
        tokenId: token.id,
        tokenNumber: token.token_number,
        status: 'WAITING',
      },
      `Token #${token.token_number} recalled and returned to queue`
    );
  } catch (err) {
    logger.error(`recallToken error: ${err.message}`);
    return next(err);
  }
}

/**
 * 9. pauseQueue
 * POST /api/queue/pause
 * Body: { doctor_id }
 */
async function pauseQueue(req, res, next) {
  const doctorId = parseInt(req.body.doctor_id, 10);

  if (!doctorId) {
    return badRequest(res, 'doctor_id is required');
  }

  try {
    const [doctorRows] = await pool.query(
      `SELECT d.id, d.user_id, u.name AS doctor_name FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];

    if (req.user && req.user.role === 'doctor' && doctor.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to pause this queue');
    }

    // Update doctor's queue_paused status
    await pool.query(`UPDATE doctors SET queue_paused = TRUE WHERE id = ?`, [doctorId]);

    // Notify all WAITING/APPROACHING tokens for that doctor today
    const [waitingTokens] = await pool.query(
      `SELECT id, qr_secret FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING', 'APPROACHING')`,
      [doctorId]
    );

    for (const t of waitingTokens) {
      await createNotification(
        t.id,
        'delayed',
        `The queue for Dr. ${doctor.doctor_name} is temporarily paused. Consultations will resume shortly.`,
        t.qr_secret
      );
    }

    // Broadcast pause events
    safeEmitQueuePaused(doctorId, true);
    await safeBroadcast(doctorId);

    return success(
      res,
      { doctorId, queuePaused: true },
      `Queue for Dr. ${doctor.doctor_name} has been paused`
    );
  } catch (err) {
    logger.error(`pauseQueue error: ${err.message}`);
    return next(err);
  }
}

/**
 * 10. resumeQueue
 * POST /api/queue/resume
 * Body: { doctor_id }
 */
async function resumeQueue(req, res, next) {
  const doctorId = parseInt(req.body.doctor_id, 10);

  if (!doctorId) {
    return badRequest(res, 'doctor_id is required');
  }

  try {
    const [doctorRows] = await pool.query(
      `SELECT d.id, d.user_id, u.name AS doctor_name FROM doctors d
       JOIN users u ON u.id = d.user_id
       WHERE d.id = ?`,
      [doctorId]
    );
    if (!doctorRows.length) {
      return notFound(res, 'Doctor not found');
    }
    const doctor = doctorRows[0];

    if (req.user && req.user.role === 'doctor' && doctor.user_id !== req.user.id) {
      return forbidden(res, 'You are not authorized to resume this queue');
    }

    // Update doctor's queue_paused status
    await pool.query(`UPDATE doctors SET queue_paused = FALSE WHERE id = ?`, [doctorId]);

    // Broadcast resume events
    safeEmitQueuePaused(doctorId, false);
    await safeBroadcast(doctorId);

    return success(
      res,
      { doctorId, queuePaused: false },
      `Queue for Dr. ${doctor.doctor_name} has been resumed`
    );
  } catch (err) {
    logger.error(`resumeQueue error: ${err.message}`);
    return next(err);
  }
}

/**
 * 11. assignPriority
 * POST /api/queue/priority
 * Body: { token_id, priority, priority_category?, reason? }
 * Role: receptionist, admin
 */
async function assignPriority(req, res, next) {
  const { token_id, priority, priority_category, reason } = req.body;
  const tokenId = parseInt(token_id, 10);

  if (!tokenId || priority === undefined) {
    return badRequest(res, 'token_id and priority (0 or 1) are required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT id, token_number, doctor_id, priority, priority_category, status, qr_secret
       FROM queue_tokens WHERE id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Token must be WAITING or APPROACHING
    if (!['WAITING', 'APPROACHING'].includes(token.status)) {
      return badRequest(
        res,
        `Priority can only be modified for WAITING or APPROACHING tokens. Current status: '${token.status}'`
      );
    }

    const oldPriority = token.priority;
    const oldCategory = token.priority_category;
    const newPriority = parseInt(priority, 10) ? 1 : 0;
    const newCategory = priority_category || null;

    // Update token priority
    await pool.query(
      `UPDATE queue_tokens SET priority = ?, priority_category = ? WHERE id = ?`,
      [newPriority, newCategory, tokenId]
    );

    // Insert into priority_audit_logs
    await pool.query(
      `INSERT INTO priority_audit_logs
       (token_id, changed_by, old_priority, new_priority, old_category, new_category, reason)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [tokenId, req.user.id, oldPriority, newPriority, oldCategory, newCategory, reason || null]
    );

    // Broadcast queue update
    await safeBroadcast(token.doctor_id);

    return success(
      res,
      {
        tokenId,
        tokenNumber: token.token_number,
        oldPriority,
        newPriority,
        oldCategory,
        newCategory,
        reason: reason || null,
      },
      `Priority updated for Token #${token.token_number}`
    );
  } catch (err) {
    logger.error(`assignPriority error: ${err.message}`);
    return next(err);
  }
}

/**
 * 12. getWaitingRoomDisplay
 * GET /api/queue/display/:doctorId
 * Public endpoint
 */
async function getWaitingRoomDisplay(req, res, next) {
  const doctorId = parseInt(req.params.doctorId, 10);

  if (isNaN(doctorId)) {
    return badRequest(res, 'Valid doctorId is required');
  }

  try {
    const displayData = await getDisplayData(doctorId);
    if (!displayData) {
      return notFound(res, 'Doctor not found');
    }

    return success(res, displayData, 'Waiting room display data retrieved');
  } catch (err) {
    logger.error(`getWaitingRoomDisplay error: ${err.message}`);
    return next(err);
  }
}

/**
 * 13. cancelToken
 * POST /api/queue/cancel/:tokenId
 * Role: receptionist, admin
 */
async function cancelToken(req, res, next) {
  const tokenId = parseInt(req.params.tokenId || req.body.token_id, 10);

  if (!tokenId) {
    return badRequest(res, 'tokenId is required');
  }

  try {
    const [tokenRows] = await pool.query(
      `SELECT id, token_number, doctor_id, status, qr_secret FROM queue_tokens WHERE id = ?`,
      [tokenId]
    );
    if (!tokenRows.length) {
      return notFound(res, 'Token not found');
    }
    const token = tokenRows[0];

    // Token must be WAITING or APPROACHING
    if (!['WAITING', 'APPROACHING'].includes(token.status)) {
      return badRequest(
        res,
        `Cannot cancel token with status '${token.status}'. Only WAITING or APPROACHING tokens can be cancelled.`
      );
    }

    // Update status to CANCELLED
    await pool.query(`UPDATE queue_tokens SET status = 'CANCELLED' WHERE id = ?`, [tokenId]);

    // Create notification
    await createNotification(
      token.id,
      'general',
      `Token #${token.token_number} has been cancelled by hospital staff.`,
      token.qr_secret
    );

    // Real-time broadcasts
    await safeBroadcast(token.doctor_id);
    safeEmitTokenStatus(token.qr_secret, {
      tokenId: token.id,
      tokenNumber: token.token_number,
      status: 'CANCELLED',
    });

    return success(
      res,
      {
        tokenId: token.id,
        tokenNumber: token.token_number,
        status: 'CANCELLED',
      },
      `Token #${token.token_number} has been cancelled`
    );
  } catch (err) {
    logger.error(`cancelToken error: ${err.message}`);
    return next(err);
  }
}

module.exports = {
  createToken,
  getTokenByQRSecret,
  lookupByTokenNumber,
  callNext,
  startConsultation,
  completeConsultation,
  skipToken,
  recallToken,
  pauseQueue,
  resumeQueue,
  assignPriority,
  getWaitingRoomDisplay,
  cancelToken,
};

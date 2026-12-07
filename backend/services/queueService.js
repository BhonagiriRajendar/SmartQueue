const pool = require('../config/db');
const { estimateWaitTime } = require('./waitTimeService');
const logger = require('../utils/logger');

/**
 * Get the next token number for a doctor for today using a MySQL transaction
 * with SELECT ... FOR UPDATE to prevent race conditions and duplicate token numbers.
 *
 * @param {object} connection - MySQL connection (from pool.getConnection())
 * @param {number} doctorId
 * @returns {Promise<number>} The next token number to assign
 */
async function getNextTokenNumber(connection, doctorId) {
  const today = new Date().toISOString().split('T')[0]; // YYYY-MM-DD

  // Lock the row for this doctor+date
  const [rows] = await connection.query(
    `SELECT next_number FROM token_sequences WHERE doctor_id = ? AND token_date = ? FOR UPDATE`,
    [doctorId, today]
  );

  let nextNumber;

  if (rows.length === 0) {
    // First token of the day — insert sequence starting at 1
    await connection.query(
      `INSERT INTO token_sequences (doctor_id, token_date, next_number) VALUES (?, ?, 2)`,
      [doctorId, today]
    );
    nextNumber = 1;
  } else {
    nextNumber = rows[0].next_number;
    await connection.query(
      `UPDATE token_sequences SET next_number = next_number + 1 WHERE doctor_id = ? AND token_date = ?`,
      [doctorId, today]
    );
  }

  return nextNumber;
}

/**
 * Calculate the queue position of a token.
 * Position is 1-based: 1 = next to be called.
 *
 * Rules:
 * - Only counts tokens with status WAITING, APPROACHING, or CALLED
 * - Higher priority tokens come first (priority DESC)
 * - Within same priority, earlier created_at comes first
 * - The token itself is included in the count (its position)
 *
 * @param {number} tokenId
 * @returns {Promise<number>} 1-based position, or 0 if not in active queue
 */
async function getQueuePosition(tokenId) {
  const [tokenRows] = await pool.query(
    `SELECT doctor_id, priority, created_at, status, token_date FROM queue_tokens WHERE id = ?`,
    [tokenId]
  );

  if (!tokenRows.length) return 0;
  const token = tokenRows[0];

  if (!['WAITING', 'APPROACHING', 'CALLED'].includes(token.status)) {
    return 0;
  }

  // Count how many active tokens come before this one in the priority-ordered queue
  const [countRows] = await pool.query(
    `SELECT COUNT(*) AS position_before FROM queue_tokens
     WHERE doctor_id = ?
       AND token_date = ?
       AND status IN ('WAITING', 'APPROACHING', 'CALLED')
       AND (
         priority > ?
         OR (priority = ? AND created_at < ?)
       )`,
    [token.doctor_id, token.token_date, token.priority, token.priority, token.created_at]
  );

  return parseInt(countRows[0].position_before, 10) + 1;
}

/**
 * Get the full enriched queue for a doctor (today's date).
 * Includes position, estimated wait time, and patient info (for staff views).
 *
 * @param {number} doctorId
 * @param {boolean} [includePatientInfo=false] - Include patient name/contact (staff only)
 * @returns {Promise<Array>}
 */
async function getDoctorQueue(doctorId, includePatientInfo = false) {
  const patientFields = includePatientInfo
    ? `, p.full_name AS patient_name, p.age, p.gender, p.contact_number`
    : `, 'Patient' AS patient_name`; // Safe: no PII for public views

  const [rows] = await pool.query(
    `SELECT
       qt.id,
       qt.token_number,
       qt.status,
       qt.priority,
       qt.priority_category,
       qt.created_at,
       qt.called_at,
       qt.qr_secret,
       qt.patient_id,
       d.id AS doctor_id,
       u.name AS doctor_name,
       dept.name AS department_name
       ${patientFields}
     FROM queue_tokens qt
     JOIN patients p ON p.id = qt.patient_id
     JOIN doctors d ON d.id = qt.doctor_id
     JOIN users u ON u.id = d.user_id
     JOIN departments dept ON dept.id = qt.department_id
     WHERE qt.doctor_id = ? AND qt.token_date = CURDATE()
       AND qt.status IN ('WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION')
     ORDER BY
       FIELD(qt.status, 'IN_CONSULTATION', 'CALLED', 'APPROACHING', 'WAITING'),
       qt.priority DESC,
       qt.created_at ASC`,
    [doctorId]
  );

  // Enrich each token with queue position and wait time estimate
  const enriched = await Promise.all(
    rows.map(async (token, index) => {
      // Position for waiting/approaching/called only
      let position = 0;
      if (['WAITING', 'APPROACHING', 'CALLED'].includes(token.status)) {
        position = await getQueuePosition(token.id);
      }

      // Patients ahead (excluding self and those in consultation)
      const patientsAhead = Math.max(0, position - 1);

      const waitInfo = await estimateWaitTime(doctorId, patientsAhead);

      return {
        ...token,
        qr_secret: undefined, // Never send QR secret in queue list
        position,
        patientsAhead,
        estimatedWaitMinutes: waitInfo.estimatedMinutes,
        waitTimeIsEstimate: waitInfo.isEstimate,
        waitFallbackUsed: waitInfo.fallbackUsed,
      };
    })
  );

  return enriched;
}

/**
 * Get a single token's full status, enriched with position and wait time.
 * Public endpoint — does NOT include patient PII.
 *
 * @param {string} qrSecret
 * @returns {Promise<object|null>}
 */
async function getTokenStatus(qrSecret) {
  const [rows] = await pool.query(
    `SELECT
       qt.id,
       qt.token_number,
       qt.status,
       qt.priority,
       qt.priority_category,
       qt.created_at,
       qt.called_at,
       qt.doctor_id,
       qt.token_date,
       u.name AS doctor_name,
       dept.name AS department_name,
       p.full_name AS patient_name,
       p.age
     FROM queue_tokens qt
     JOIN patients p ON p.id = qt.patient_id
     JOIN doctors d ON d.id = qt.doctor_id
     JOIN users u ON u.id = d.user_id
     JOIN departments dept ON dept.id = qt.department_id
     WHERE qt.qr_secret = ?`,
    [qrSecret]
  );

  if (!rows.length) return null;

  const token = rows[0];

  // Get current serving token for this doctor today
  const [servingRows] = await pool.query(
    `SELECT token_number FROM queue_tokens
     WHERE doctor_id = ? AND token_date = ? AND status IN ('CALLED', 'IN_CONSULTATION')
     ORDER BY called_at DESC LIMIT 1`,
    [token.doctor_id, token.token_date]
  );

  const currentServingToken = servingRows[0]?.token_number || null;

  // Get queue position
  const position = await getQueuePosition(token.id);
  const patientsAhead = Math.max(0, position - 1);

  const waitInfo = await estimateWaitTime(token.doctor_id, patientsAhead);

  // Check if queue is paused
  const [doctorRows] = await pool.query(
    `SELECT queue_paused FROM doctors WHERE id = ?`,
    [token.doctor_id]
  );
  const queuePaused = doctorRows[0]?.queue_paused || false;

  return {
    tokenId: token.id,
    tokenNumber: token.token_number,
    status: token.status,
    priority: token.priority,
    priorityCategory: token.priority_category,
    doctorName: token.doctor_name,
    departmentName: token.department_name,
    // Partial patient info — first name only for display
    patientFirstName: token.patient_name ? token.patient_name.split(' ')[0] : 'Patient',
    tokenDate: token.token_date,
    createdAt: token.created_at,
    calledAt: token.called_at,
    currentServingToken,
    position,
    patientsAhead,
    estimatedWaitMinutes: waitInfo.estimatedMinutes,
    estimatedWaitFormatted: `~${waitInfo.estimatedMinutes} min`,
    waitTimeIsEstimate: true,
    waitFallbackUsed: waitInfo.fallbackUsed,
    queuePaused,
  };
}

/**
 * Get the next WAITING token in priority order for a doctor.
 * Returns null if no waiting tokens exist.
 *
 * @param {number} doctorId
 * @returns {Promise<object|null>}
 */
async function getNextWaitingToken(doctorId) {
  const [rows] = await pool.query(
    `SELECT qt.id, qt.token_number, qt.patient_id, qt.qr_secret,
            p.full_name AS patient_name
     FROM queue_tokens qt
     JOIN patients p ON p.id = qt.patient_id
     WHERE qt.doctor_id = ? AND qt.token_date = CURDATE()
       AND qt.status = 'WAITING'
     ORDER BY qt.priority DESC, qt.created_at ASC
     LIMIT 1`,
    [doctorId]
  );
  return rows[0] || null;
}

/**
 * Transition a token's status with a MySQL transaction.
 * Records timestamps and updates related tables as needed.
 *
 * @param {number} tokenId
 * @param {string} newStatus
 * @param {object} [extra] - Extra fields to update (called_at, etc.)
 * @returns {Promise<void>}
 */
async function updateTokenStatus(tokenId, newStatus, extra = {}) {
  const allowedStatuses = ['WAITING', 'APPROACHING', 'CALLED', 'IN_CONSULTATION', 'COMPLETED', 'SKIPPED', 'CANCELLED'];
  if (!allowedStatuses.includes(newStatus)) {
    throw new Error(`Invalid status: ${newStatus}`);
  }

  const fields = { status: newStatus, ...extra };
  const setClauses = Object.keys(fields).map((k) => `${k} = ?`).join(', ');
  const values = [...Object.values(fields), tokenId];

  await pool.query(`UPDATE queue_tokens SET ${setClauses} WHERE id = ?`, values);
}

/**
 * Get waiting-room display data for a doctor.
 * Public endpoint — returns only token numbers, NO patient names.
 *
 * @param {number} doctorId
 * @returns {Promise<object>}
 */
async function getWaitingRoomDisplay(doctorId) {
  const [doctorRows] = await pool.query(
    `SELECT d.id, u.name AS doctor_name, d.queue_paused, dept.name AS department_name
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id AND dd.is_primary = TRUE
     LEFT JOIN departments dept ON dept.id = dd.department_id
     WHERE d.id = ?`,
    [doctorId]
  );

  if (!doctorRows.length) return null;
  const doctor = doctorRows[0];

  const [currentRows] = await pool.query(
    `SELECT token_number FROM queue_tokens
     WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('CALLED', 'IN_CONSULTATION')
     ORDER BY called_at DESC LIMIT 1`,
    [doctorId]
  );

  const [nextRows] = await pool.query(
    `SELECT token_number FROM queue_tokens
     WHERE doctor_id = ? AND token_date = CURDATE() AND status IN ('WAITING', 'APPROACHING')
     ORDER BY priority DESC, created_at ASC
     LIMIT 5`,
    [doctorId]
  );

  const [statsRows] = await pool.query(
    `SELECT
       COUNT(CASE WHEN status = 'WAITING' THEN 1 END) AS waiting_count,
       COUNT(CASE WHEN status IN ('CALLED','APPROACHING') THEN 1 END) AS called_count,
       COUNT(CASE WHEN status = 'COMPLETED' THEN 1 END) AS completed_count
     FROM queue_tokens
     WHERE doctor_id = ? AND token_date = CURDATE()`,
    [doctorId]
  );

  return {
    doctorId: doctor.id,
    doctorName: doctor.doctor_name,
    departmentName: doctor.department_name,
    queuePaused: Boolean(doctor.queue_paused),
    currentToken: currentRows[0]?.token_number || null,
    nextTokens: nextRows.map((r) => r.token_number),
    stats: {
      waiting: parseInt(statsRows[0]?.waiting_count || 0, 10),
      called: parseInt(statsRows[0]?.called_count || 0, 10),
      completed: parseInt(statsRows[0]?.completed_count || 0, 10),
    },
  };
}

module.exports = {
  getNextTokenNumber,
  getQueuePosition,
  getDoctorQueue,
  getTokenStatus,
  getNextWaitingToken,
  updateTokenStatus,
  getWaitingRoomDisplay,
};

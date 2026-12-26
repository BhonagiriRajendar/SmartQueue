const pool = require('../config/db');
const ApiError = require('../utils/ApiError');
const queueService = require('./queueService');
const notificationService = require('./notificationService');

const AVAILABILITY_STATUS = ['AVAILABLE', 'BUSY', 'ON_BREAK', 'UNAVAILABLE'];

async function setAvailability(doctorId, status, reason, actor) {
  if (!AVAILABILITY_STATUS.includes(status)) throw ApiError.badRequest('Unsupported availability status');
  const result = await queueService.withTransaction(async (connection) => {
    const [rows] = await connection.execute(
      'SELECT id, user_id, availability_status FROM doctors WHERE id = ? LIMIT 1 FOR UPDATE',
      [doctorId],
    );
    const doctor = rows[0];
    if (!doctor) throw ApiError.notFound('Doctor not found');
    if (actor.role === 'doctor' && Number(actor.id) !== Number(doctor.user_id)) {
      throw ApiError.forbidden('You are not assigned to this doctor');
    }
    await connection.execute(
      `UPDATE doctors
       SET availability_status = ?, availability_reason = ?, availability_updated_at = NOW(),
           is_available = ?
       WHERE id = ?`,
      [status, reason || null, status === 'AVAILABLE' ? 1 : 0, doctorId],
    );
    await connection.execute(
      `INSERT INTO doctor_availability_logs
       (doctor_id, old_status, new_status, reason, changed_by)
       VALUES (?, ?, ?, ?, ?)`,
      [doctorId, doctor.availability_status, status, reason || null, actor.id],
    );
    return { doctorId, status };
  });

  if (status !== 'AVAILABLE') {
    const [tokens] = await pool.execute(
      `SELECT id FROM queue_tokens
       WHERE doctor_id = ? AND token_date = CURDATE()
         AND status IN ('WAITING','APPROACHING')`,
      [doctorId],
    );
    await Promise.all(tokens.map((token) => notificationService.createNotification({
      tokenId: token.id,
      type: 'doctor_unavailable',
      message: 'Your doctor availability changed. Your estimated waiting time was updated.',
      dedupeKey: `doctor-unavailable:${doctorId}:${status}`,
    })));
  }
  await queueService.notifyQueueChanged(doctorId);
  return result;
}

async function reassignToken(tokenId, targetDoctorId, reason, actor) {
  return queueService.withTransaction(async (connection) => {
    const [tokens] = await connection.execute(
      `SELECT qt.id, qt.doctor_id, qt.department_id, qt.status, d.user_id
       FROM queue_tokens qt JOIN doctors d ON d.id = qt.doctor_id
       WHERE qt.id = ? LIMIT 1 FOR UPDATE`,
      [tokenId],
    );
    const token = tokens[0];
    if (!token) throw ApiError.notFound('Queue token not found');
    if (!['WAITING', 'APPROACHING'].includes(token.status)) {
      throw ApiError.conflict('Only waiting patients can be reassigned');
    }
    if (actor.role === 'doctor' && Number(actor.id) !== Number(token.user_id)) {
      throw ApiError.forbidden('This queue token belongs to another doctor');
    }
    const [targets] = await connection.execute(
      `SELECT d.id, d.is_available, dd.department_id
       FROM doctors d JOIN doctor_departments dd ON dd.doctor_id = d.id
       WHERE d.id = ? AND dd.department_id = ? LIMIT 1 FOR UPDATE`,
      [targetDoctorId, token.department_id],
    );
    if (!targets[0] || !targets[0].is_available) {
      throw ApiError.conflict('The target doctor is unavailable or not assigned to this department');
    }
    await connection.execute(
      'UPDATE queue_tokens SET doctor_id = ?, queue_order_at = NOW() WHERE id = ?',
      [targetDoctorId, token.id],
    );
    await connection.execute(
      `INSERT INTO doctor_reassignments
       (token_id, from_doctor_id, to_doctor_id, reason, approved_by)
       VALUES (?, ?, ?, ?, ?)`,
      [token.id, token.doctor_id, targetDoctorId, reason, actor.id],
    );
    await connection.execute(
      `INSERT INTO queue_audit_logs
       (token_id, action, old_status, new_status, changed_by, reason)
       VALUES (?, 'REASSIGNED', ?, ?, ?, ?)`,
      [token.id, token.status, token.status, actor.id, reason],
    );
    return { token_id: token.id, from_doctor_id: token.doctor_id, to_doctor_id: targetDoctorId };
  }).then(async (result) => {
    await notificationService.createNotification({
      tokenId,
      type: 'reassigned',
      message: 'Your queue assignment changed. Your updated estimated waiting time is available.',
      dedupeKey: `reassigned:${tokenId}:${targetDoctorId}`,
    });
    await queueService.notifyQueueChanged(result.from_doctor_id);
    await queueService.notifyQueueChanged(result.to_doctor_id);
    return result;
  });
}

async function getWorkload(departmentId = null) {
  const params = departmentId ? [departmentId] : [];
  const departmentFilter = departmentId
    ? 'WHERE dd.department_id = ?'
    : '';
  const [rows] = await pool.execute(
    `SELECT d.id, d.user_id, d.availability_status, d.is_available, d.queue_paused,
            u.name, COUNT(qt.id) AS waiting_count
     FROM doctors d
     JOIN users u ON u.id = d.user_id
     LEFT JOIN doctor_departments dd ON dd.doctor_id = d.id
     LEFT JOIN queue_tokens qt ON qt.doctor_id = d.id AND qt.token_date = CURDATE()
       AND qt.status IN ('WAITING','APPROACHING','CALLED','IN_CONSULTATION')
     ${departmentFilter}
     GROUP BY d.id, d.user_id, d.availability_status, d.is_available, d.queue_paused, u.name
     ORDER BY waiting_count ASC, u.name`,
    params,
  );
  return rows;
}

async function setSchedule(doctorId, schedules, actor) {
  if (actor.role !== 'admin') throw ApiError.forbidden('Only administrators can configure schedules');
  return queueService.withTransaction(async (connection) => {
    const [doctors] = await connection.execute('SELECT id FROM doctors WHERE id = ? LIMIT 1 FOR UPDATE', [doctorId]);
    if (!doctors[0]) throw ApiError.notFound('Doctor not found');
    await connection.execute('DELETE FROM doctor_schedules WHERE doctor_id = ?', [doctorId]);
    for (const schedule of schedules) {
      await connection.execute(
        `INSERT INTO doctor_schedules (doctor_id, weekday, start_time, end_time)
         VALUES (?, ?, ?, ?)`,
        [doctorId, schedule.weekday, schedule.start_time, schedule.end_time],
      );
    }
    return { doctor_id: doctorId, schedule_count: schedules.length };
  });
}

module.exports = { AVAILABILITY_STATUS, setAvailability, reassignToken, getWorkload, setSchedule };

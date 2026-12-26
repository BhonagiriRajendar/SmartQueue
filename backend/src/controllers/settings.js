const pool = require('../config/db');
const asyncHandler = require('../utils/asyncHandler');
const ApiError = require('../utils/ApiError');

async function loadSettings(doctorId) {
  const [rows] = await pool.execute(
    `SELECT doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day,
            recall_wait_minutes, grace_period_minutes, max_recall_count,
            mandatory_check_in, priority_fairness_interval, priority_escalation_minutes
     FROM queue_settings WHERE doctor_id = ? LIMIT 1`,
    [doctorId],
  );
  if (rows[0]) {
    return { ...rows[0], daily_reset: Boolean(rows[0].daily_reset) };
  }
  return {
    doctor_id: doctorId,
    fallback_duration_minutes: 10,
    daily_reset: true,
    max_tokens_per_day: 50,
    recall_wait_minutes: 5,
    grace_period_minutes: 5,
    max_recall_count: 2,
    mandatory_check_in: true,
    priority_fairness_interval: 4,
    priority_escalation_minutes: 60,
  };
}

const get = asyncHandler(async (req, res) => {
  const doctorId = req.params.doctorId;
  const [doctors] = await pool.execute('SELECT id FROM doctors WHERE id = ? LIMIT 1', [doctorId]);
  if (!doctors[0]) throw ApiError.notFound('Doctor not found');
  res.json({ success: true, data: await loadSettings(doctorId) });
});

const update = asyncHandler(async (req, res) => {
  const doctorId = req.params.doctorId;
  const [doctors] = await pool.execute('SELECT id FROM doctors WHERE id = ? LIMIT 1', [doctorId]);
  if (!doctors[0]) throw ApiError.notFound('Doctor not found');
  const {
    fallback_duration_minutes: fallbackMinutes,
    daily_reset: dailyReset,
    max_tokens_per_day: maxTokens,
    recall_wait_minutes: recallWait,
    grace_period_minutes: gracePeriod,
    max_recall_count: maxRecall,
    mandatory_check_in: mandatoryCheckIn,
    priority_fairness_interval: fairnessInterval,
    priority_escalation_minutes: escalationMinutes,
  } = req.body;
  await pool.execute(
    `INSERT INTO queue_settings
       (doctor_id, fallback_duration_minutes, daily_reset, max_tokens_per_day, recall_wait_minutes,
        grace_period_minutes, max_recall_count, mandatory_check_in,
        priority_fairness_interval, priority_escalation_minutes)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
     ON DUPLICATE KEY UPDATE fallback_duration_minutes = VALUES(fallback_duration_minutes),
       daily_reset = VALUES(daily_reset), max_tokens_per_day = VALUES(max_tokens_per_day),
       recall_wait_minutes = VALUES(recall_wait_minutes),
       grace_period_minutes = VALUES(grace_period_minutes),
       max_recall_count = VALUES(max_recall_count),
       mandatory_check_in = VALUES(mandatory_check_in),
       priority_fairness_interval = VALUES(priority_fairness_interval),
       priority_escalation_minutes = VALUES(priority_escalation_minutes)`,
    [doctorId, fallbackMinutes, dailyReset ? 1 : 0, maxTokens, recallWait,
      gracePeriod, maxRecall, mandatoryCheckIn ? 1 : 0, fairnessInterval, escalationMinutes],
  );
  res.json({ success: true, data: await loadSettings(doctorId) });
});

module.exports = { get, update };
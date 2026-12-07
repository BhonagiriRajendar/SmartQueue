const pool = require('../config/db');
const logger = require('../utils/logger');

const DEFAULT_FALLBACK_MINUTES = 10;
const MIN_HISTORY_COUNT = 3;
const HISTORY_DAYS = 7;
const HISTORY_LIMIT = 20;

/**
 * Calculate the average consultation duration for a doctor
 * based on recent completed consultations.
 *
 * Uses the last HISTORY_LIMIT consultations from the past HISTORY_DAYS days.
 * Falls back to the doctor's configured fallback_duration_minutes when
 * there is insufficient history.
 *
 * @param {number} doctorId
 * @returns {Promise<{ avgSeconds: number, fromHistory: boolean, sampleCount: number, fallbackUsed: boolean }>}
 */
async function getAverageDuration(doctorId) {
  const [rows] = await pool.query(
    `SELECT
       AVG(duration_seconds) AS avg_seconds,
       COUNT(*) AS sample_count
     FROM consultations
     WHERE doctor_id = ?
       AND ended_at IS NOT NULL
       AND started_at >= DATE_SUB(NOW(), INTERVAL ? DAY)
     ORDER BY started_at DESC
     LIMIT ?`,
    [doctorId, HISTORY_DAYS, HISTORY_LIMIT]
  );

  const sampleCount = parseInt(rows[0].sample_count || 0, 10);
  const avgSeconds = parseFloat(rows[0].avg_seconds || 0);

  if (sampleCount >= MIN_HISTORY_COUNT && avgSeconds > 0) {
    return {
      avgSeconds: Math.round(avgSeconds),
      fromHistory: true,
      sampleCount,
      fallbackUsed: false,
    };
  }

  // Use configured fallback
  const [settingRows] = await pool.query(
    `SELECT fallback_duration_minutes FROM queue_settings WHERE doctor_id = ?`,
    [doctorId]
  );

  const fallbackMinutes = settingRows[0]
    ? parseInt(settingRows[0].fallback_duration_minutes, 10)
    : DEFAULT_FALLBACK_MINUTES;

  return {
    avgSeconds: fallbackMinutes * 60,
    fromHistory: false,
    sampleCount,
    fallbackUsed: true,
  };
}

/**
 * Calculate estimated waiting time for a patient at a given queue position.
 *
 * Position is 1-based: position 1 means they are next.
 * If position is 0 (currently being served), estimate is 0.
 *
 * Returns the estimate in minutes, flagged as an estimate.
 * Accounts for the patient currently IN_CONSULTATION to avoid double-counting.
 *
 * @param {number} doctorId
 * @param {number} positionAhead - Number of patients ahead (excluding the one IN_CONSULTATION)
 * @returns {Promise<{ estimatedMinutes: number, isEstimate: boolean, fallbackUsed: boolean, sampleCount: number }>}
 */
async function estimateWaitTime(doctorId, positionAhead) {
  if (positionAhead <= 0) {
    return {
      estimatedMinutes: 0,
      isEstimate: true,
      fallbackUsed: false,
      sampleCount: 0,
    };
  }

  const durationInfo = await getAverageDuration(doctorId);
  const avgMinutes = durationInfo.avgSeconds / 60;

  // Check if there's currently a patient IN_CONSULTATION — if so, they consume part of the first slot
  const [inConsultRow] = await pool.query(
    `SELECT c.started_at
     FROM queue_tokens qt
     JOIN consultations c ON c.token_id = qt.id
     WHERE qt.doctor_id = ? AND qt.status = 'IN_CONSULTATION' AND qt.token_date = CURDATE()
     LIMIT 1`,
    [doctorId]
  );

  let adjustedPositions = positionAhead;
  let timeIntoCurrentConsult = 0;

  if (inConsultRow.length > 0) {
    // Calculate how much of the current consultation has already elapsed
    const startedAt = new Date(inConsultRow[0].started_at);
    const elapsedSeconds = (Date.now() - startedAt.getTime()) / 1000;
    const remainingCurrentSeconds = Math.max(0, durationInfo.avgSeconds - elapsedSeconds);
    timeIntoCurrentConsult = remainingCurrentSeconds / 60;
    // The first slot is partially used, so total estimate = remaining current + (positionAhead) * avg
    const totalMinutes = timeIntoCurrentConsult + positionAhead * avgMinutes;
    return {
      estimatedMinutes: Math.max(1, Math.round(totalMinutes)),
      isEstimate: true,
      fallbackUsed: durationInfo.fallbackUsed,
      sampleCount: durationInfo.sampleCount,
    };
  }

  // No one in consultation right now
  const totalMinutes = adjustedPositions * avgMinutes;
  return {
    estimatedMinutes: Math.max(1, Math.round(totalMinutes)),
    isEstimate: true,
    fallbackUsed: durationInfo.fallbackUsed,
    sampleCount: durationInfo.sampleCount,
  };
}

/**
 * Format estimated wait time as a human-readable string.
 * Always includes the "~" prefix to indicate it is an estimate.
 *
 * @param {number} minutes
 * @returns {string}
 */
function formatEstimate(minutes) {
  if (minutes <= 0) return 'Your turn now';
  if (minutes < 60) return `~${minutes} min`;
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  if (mins === 0) return `~${hours}h`;
  return `~${hours}h ${mins}m`;
}

module.exports = { getAverageDuration, estimateWaitTime, formatEstimate };

const cron = require('node-cron');
const pool = require('../config/db');
const logger = require('../utils/logger');

/**
 * Token Reset Service
 *
 * Runs at midnight daily to reset token sequences for doctors
 * that have daily_reset = TRUE in their queue_settings.
 *
 * Also handles token_sequences cleanup for old dates.
 */

/**
 * Reset token sequences for all doctors with daily_reset enabled.
 * This does NOT delete existing tokens — it only resets the counter
 * so the next day starts from token number 1.
 *
 * Old token_sequence rows for past dates are cleaned up.
 */
async function resetDailyTokenSequences() {
  logger.info('Running daily token sequence reset...');

  const connection = await pool.getConnection();
  try {
    await connection.beginTransaction();

    // Get list of doctor IDs with daily_reset enabled
    const [doctors] = await connection.query(
      `SELECT doctor_id FROM queue_settings WHERE daily_reset = TRUE`
    );

    if (doctors.length === 0) {
      logger.info('No doctors with daily_reset enabled.');
      await connection.commit();
      return;
    }

    const doctorIds = doctors.map((d) => d.doctor_id);

    // Delete old token_sequences rows (older than today) for these doctors
    await connection.query(
      `DELETE FROM token_sequences
       WHERE token_date < CURDATE() AND doctor_id IN (?)`,
      [doctorIds]
    );

    logger.info(`Reset token sequences for ${doctorIds.length} doctors.`);
    await connection.commit();
  } catch (err) {
    await connection.rollback();
    logger.error(`Token sequence reset failed: ${err.message}`);
  } finally {
    connection.release();
  }
}

/**
 * Cancel WAITING and APPROACHING tokens from previous dates
 * that were never completed. This keeps the queue clean.
 */
async function cancelStalePreviousDayTokens() {
  logger.info('Cancelling stale previous-day tokens...');

  try {
    const [result] = await pool.query(
      `UPDATE queue_tokens
       SET status = 'CANCELLED'
       WHERE status IN ('WAITING', 'APPROACHING', 'CALLED')
         AND token_date < CURDATE()`
    );
    if (result.affectedRows > 0) {
      logger.info(`Cancelled ${result.affectedRows} stale token(s) from previous dates.`);
    }
  } catch (err) {
    logger.error(`Stale token cancellation failed: ${err.message}`);
  }
}

/**
 * Start the midnight cron job.
 * Schedule: 00:01 every day (1 minute past midnight to avoid edge cases).
 */
function startTokenResetCron() {
  cron.schedule('1 0 * * *', async () => {
    logger.info('Midnight cron triggered: token reset');
    await cancelStalePreviousDayTokens();
    await resetDailyTokenSequences();
  }, {
    timezone: 'Asia/Kolkata', // IST — adjust via environment if needed
  });

  logger.info('Token reset cron job scheduled (daily at 00:01 IST)');
}

module.exports = { startTokenResetCron, resetDailyTokenSequences, cancelStalePreviousDayTokens };

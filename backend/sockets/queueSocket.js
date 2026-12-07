const logger = require('../utils/logger');
const { getDoctorQueue, getWaitingRoomDisplay } = require('../services/queueService');

/**
 * Socket.IO event handlers for the queue management system.
 *
 * Rooms used:
 *   token:<qrSecret>   — patient tracking page, subscribes to their own token
 *   doctor:<doctorId>  — doctor dashboard, subscribes to their queue
 *   display:<doctorId> — waiting-room display, subscribes to public display data
 *   staff              — all authenticated staff (broadcast queue updates)
 *
 * @param {import('socket.io').Server} io
 */
function registerQueueSocket(io) {
  io.on('connection', (socket) => {
    logger.info(`Socket connected: ${socket.id}`);

    // ─── Patient: join their token's room ───────────────────────────────
    socket.on('join:token', ({ qrSecret } = {}) => {
      if (!qrSecret || typeof qrSecret !== 'string' || qrSecret.length !== 64) {
        socket.emit('error', { message: 'Invalid QR secret' });
        return;
      }
      const room = `token:${qrSecret}`;
      socket.join(room);
      logger.info(`Socket ${socket.id} joined room: ${room}`);
      socket.emit('join:ack', { room, status: 'joined' });
    });

    // ─── Doctor: join their queue room ──────────────────────────────────
    socket.on('join:doctor', ({ doctorId } = {}) => {
      if (!doctorId) return;
      const room = `doctor:${doctorId}`;
      socket.join(room);
      logger.info(`Socket ${socket.id} joined doctor room: ${room}`);
      socket.emit('join:ack', { room, status: 'joined' });
    });

    // ─── Display: join waiting-room display room ─────────────────────────
    socket.on('join:display', ({ doctorId } = {}) => {
      if (!doctorId) return;
      const room = `display:${doctorId}`;
      socket.join(room);
      logger.info(`Socket ${socket.id} joined display room: ${room}`);
      socket.emit('join:ack', { room, status: 'joined' });
    });

    // ─── Receptionist/Admin: join staff room ────────────────────────────
    socket.on('join:staff', () => {
      socket.join('staff');
      logger.info(`Socket ${socket.id} joined staff room`);
      socket.emit('join:ack', { room: 'staff', status: 'joined' });
    });

    // ─── Ping/pong heartbeat ────────────────────────────────────────────
    socket.on('ping', () => {
      socket.emit('pong', { time: Date.now() });
    });

    socket.on('disconnect', (reason) => {
      logger.info(`Socket disconnected: ${socket.id} — reason: ${reason}`);
    });

    socket.on('error', (err) => {
      logger.error(`Socket error (${socket.id}): ${err.message}`);
    });
  });
}

/**
 * Broadcast an updated queue state to all subscribers of a doctor's queue.
 * Called from queue controllers after any state change.
 *
 * @param {import('socket.io').Server} io
 * @param {number} doctorId
 */
async function broadcastQueueUpdate(io, doctorId) {
  try {
    const queue = await getDoctorQueue(doctorId, false); // Public queue (no PII)
    io.to(`doctor:${doctorId}`).emit('queue:updated', { doctorId, queue });
    io.to(`staff`).emit('queue:updated', { doctorId, queue });

    // Update waiting-room display
    const displayData = await getWaitingRoomDisplay(doctorId);
    io.to(`display:${doctorId}`).emit('display:updated', displayData);
  } catch (err) {
    logger.error(`broadcastQueueUpdate failed for doctor ${doctorId}: ${err.message}`);
  }
}

/**
 * Emit a status update for a specific token to its room.
 * Used after doctor actions (call, complete, skip).
 *
 * @param {import('socket.io').Server} io
 * @param {string} qrSecret
 * @param {object} statusData
 */
function emitTokenStatusUpdate(io, qrSecret, statusData) {
  try {
    io.to(`token:${qrSecret}`).emit('token:status', statusData);
  } catch (err) {
    logger.error(`emitTokenStatusUpdate failed: ${err.message}`);
  }
}

/**
 * Emit queue paused/resumed event.
 *
 * @param {import('socket.io').Server} io
 * @param {number} doctorId
 * @param {boolean} paused
 */
function emitQueuePaused(io, doctorId, paused) {
  try {
    io.to(`doctor:${doctorId}`).emit('queue:paused', { doctorId, paused });
    io.to(`display:${doctorId}`).emit('queue:paused', { doctorId, paused });
  } catch (err) {
    logger.error(`emitQueuePaused failed: ${err.message}`);
  }
}

module.exports = { registerQueueSocket, broadcastQueueUpdate, emitTokenStatusUpdate, emitQueuePaused };

let io;

function setSocketServer(socketServer) {
  io = socketServer;
}

function emitQueueChanged(doctorId, payload) {
  if (!io) return;
  const tokens = (payload.tokens || []).map(({ qr_secret, ...token }) => token);
  io.to(`doctor:${doctorId}`).emit('queue:updated', { doctorId, tokens });
  io.to(`display:${doctorId}`).emit('display:updated', payload.display);
  for (const token of payload.tokens || []) {
    if (token.qr_secret) {
      const { qr_secret, ...publicStatus } = token;
      io.to(`token:${qr_secret}`).emit('token:status', publicStatus);
    }
  }
}

function emitNotification(qrSecret, payload) {
  if (!io || !qrSecret) return;
  io.to(`token:${qrSecret}`).emit('notification:new', payload);
}

module.exports = { setSocketServer, emitQueueChanged, emitNotification };

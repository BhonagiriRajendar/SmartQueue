const jwt = require('jsonwebtoken');
const pool = require('../config/db');
const env = require('../config/env');
const { setSocketServer } = require('../services/realtimeService');

function configureSockets(io) {
  setSocketServer(io);
  io.use(async (socket, next) => {
    const token = socket.handshake.auth?.token;
    if (!token) return next();
    try {
      const claims = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
      if (claims.type !== 'access') return next(new Error('Invalid access token'));
      const [users] = await pool.execute(
        'SELECT id, role, is_active FROM users WHERE id = ? LIMIT 1',
        [claims.sub],
      );
      if (!users[0] || !users[0].is_active) return next(new Error('Staff account is inactive'));
      socket.data.user = users[0];
      next();
    } catch (error) {
      next(new Error('Invalid or expired access token'));
    }
  });

  io.on('connection', (socket) => {
    socket.on('join:token', async ({ qrSecret } = {}) => {
      if (typeof qrSecret !== 'string' || !/^[a-f0-9]{64}$/i.test(qrSecret)) return;
      const [rows] = await pool.execute('SELECT id FROM queue_tokens WHERE qr_secret = ? LIMIT 1', [qrSecret]);
      if (rows[0]) socket.join(`token:${qrSecret}`);
    });

    socket.on('join:display', ({ doctorId } = {}) => {
      const id = Number(doctorId);
      if (Number.isInteger(id) && id > 0) socket.join(`display:${id}`);
    });

    socket.on('join:doctor', async ({ doctorId } = {}) => {
      const user = socket.data.user;
      const id = Number(doctorId);
      if (!user || !['admin', 'doctor', 'receptionist'].includes(user.role) || !Number.isInteger(id) || id < 1) return;
      if (user.role === 'doctor') {
        const [rows] = await pool.execute('SELECT id FROM doctors WHERE id = ? AND user_id = ? LIMIT 1', [id, user.id]);
        if (!rows[0]) return;
      }
      socket.join(`doctor:${id}`);
    });

    socket.on('leave:room', ({ room } = {}) => {
      if (typeof room === 'string' && /^(doctor|display|token):[a-zA-Z0-9_-]+$/.test(room)) {
        socket.leave(room);
      }
    });
  });
}

module.exports = { configureSockets };
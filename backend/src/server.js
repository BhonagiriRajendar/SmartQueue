require('dotenv').config();
const http = require('http');
const { Server } = require('socket.io');
const app = require('./app');
const env = require('./config/env');
const pool = require('./config/db');
const { configureSockets } = require('./sockets');
const queueService = require('./services/queueService');
const notificationService = require('./services/notificationService');
const cron = require('node-cron');

async function start() {
  env.assertRuntimeConfig();
  await pool.query('SELECT 1');
  const server = http.createServer(app);
  const io = new Server(server, {
    cors: { origin: env.corsOrigin, methods: ['GET', 'POST'] },
  });
  configureSockets(io);
  const recallJob = cron.schedule('* * * * *', () => {
    queueService.expireRecalledTokens().catch((error) => {
      console.error('Recalled-token expiry failed:', error);
    });
    const gracePeriodJob = cron.schedule('* * * * *', () => {
      queueService.expireGracePeriods().catch((error) => {
        console.error('Grace-period expiry failed:', error);
      });
    });
    const notificationRetryJob = cron.schedule('*/5 * * * *', () => {
      notificationService.retryFailedNotifications().catch((error) => {
        console.error('Notification retry failed:', error);
      });
    });
  });

  server.listen(env.port, () => {
    console.log(`SmartQueue API listening on port ${env.port}`);
  });

  const shutdown = async () => {
    recallJob.stop();
    gracePeriodJob.stop();
    notificationRetryJob.stop();
    io.close();
    server.close(async () => {
      await pool.end();
      process.exit(0);
    });
  };
  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);
}

start().catch((error) => {
  console.error('SmartQueue could not start:', error.message);
  process.exitCode = 1;
});
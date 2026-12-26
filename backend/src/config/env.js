const env = {
  nodeEnv: process.env.NODE_ENV || 'development',
  port: Number.parseInt(process.env.PORT || '5000', 10),
  corsOrigin: process.env.FRONTEND_URL || 'http://localhost:5173',
  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  jwtSecret: process.env.JWT_SECRET || '',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '15m',
  jwtRefreshSecret: process.env.JWT_REFRESH_SECRET || '',
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',
  db: {
    host: process.env.DB_HOST || 'localhost',
    port: Number.parseInt(process.env.DB_PORT || '3306', 10),
    user: process.env.DB_USER || 'root',
    password: process.env.DB_PASSWORD || '',
    database: process.env.DB_NAME || 'smartqueue',
    connectionLimit: Number.parseInt(process.env.DB_CONNECTION_LIMIT || '10', 10),
  },
  rateLimitWindowMs: Number.parseInt(process.env.RATE_LIMIT_WINDOW_MS || '900000', 10),
  rateLimitMax: Number.parseInt(process.env.RATE_LIMIT_MAX || '100', 10),
  publicRateLimitMax: Number.parseInt(process.env.PUBLIC_RATE_LIMIT_MAX || '30', 10),
  vapidPublicKey: process.env.VAPID_PUBLIC_KEY || '',
  vapidPrivateKey: process.env.VAPID_PRIVATE_KEY || '',
  vapidEmail: process.env.VAPID_EMAIL || 'mailto:admin@smartqueue.local',
  fcmServerKey: process.env.FCM_SERVER_KEY || '',
  fcmEndpoint: process.env.FCM_ENDPOINT || '',
  smsEndpoint: process.env.SMS_ENDPOINT || '',
  smsApiKey: process.env.SMS_API_KEY || '',
};

env.assertRuntimeConfig = () => {
  const problems = [];
  if (!Number.isInteger(env.port) || env.port < 1 || env.port > 65535) {
    problems.push('PORT must be a valid TCP port');
  }
  if (env.jwtSecret.length < 32 || /your_|change_me|placeholder/i.test(env.jwtSecret)) {
    problems.push('JWT_SECRET must be a unique random value of at least 32 characters');
  }
  if (env.jwtRefreshSecret.length < 32 || /your_|change_me|placeholder/i.test(env.jwtRefreshSecret)) {
    problems.push('JWT_REFRESH_SECRET must be a different unique random value of at least 32 characters');
  }
  if (env.jwtSecret && env.jwtRefreshSecret && env.jwtSecret === env.jwtRefreshSecret) {
    problems.push('JWT_SECRET and JWT_REFRESH_SECRET must be different');
  }
  if (problems.length) {
    throw new Error(`Invalid server configuration:\n- ${problems.join('\n- ')}`);
  }
};

module.exports = env;
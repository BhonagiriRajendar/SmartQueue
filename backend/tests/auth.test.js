process.env.JWT_SECRET = 'test-only-access-secret-that-is-long-enough';
process.env.JWT_REFRESH_SECRET = 'test-only-refresh-secret-that-is-long-enough';

const jwt = require('jsonwebtoken');
const env = require('../src/config/env');
const { createAccessToken } = require('../src/controllers/auth');

describe('staff access authentication', () => {
  test('issues short-lived access JWTs with the expected user identity and type', () => {
    const token = createAccessToken({ id: 42 });
    const claims = jwt.verify(token, env.jwtSecret, { algorithms: ['HS256'] });
    expect(claims.sub).toBe('42');
    expect(claims.type).toBe('access');
    expect(claims.exp).toBeGreaterThan(claims.iat);
  });
});